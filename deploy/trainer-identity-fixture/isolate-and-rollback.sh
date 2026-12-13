#!/usr/bin/env bash
set -euo pipefail
if [[ "${GITHUB_ACTIONS:-}" != true || "${RUNNER_ENVIRONMENT:-}" != github-hosted ||
      "${TRAINER_SYSTEMD_REHEARSAL:-}" != synthetic || "${RUNNER_TEMP:-}" != /home/runner/work/_temp ||
      "$(cat /proc/1/comm)" != systemd || "$EUID" != 0 ]]; then
  echo "Refusing: this fixture requires the disposable hosted GitHub systemd runner." >&2
  exit 2
fi
name_a=dottrainerqa09a
name_b=dottrainerqa09b
unit_a=dot-trainer-qa09-a.service
unit_b=dot-trainer-qa09-b.service
port_a=41311
port_b=41312
for user in "$name_a" "$name_b"; do
  if getent passwd "$user" >/dev/null || getent group "$user" >/dev/null; then
    echo "Fixture identity already exists: $user" >&2; exit 2
  fi
done
for unit in "$unit_a" "$unit_b"; do
  if systemctl cat "$unit" >/dev/null 2>&1 || [[ -e "/etc/systemd/system/$unit" ]]; then
    echo "Fixture service already exists: $unit" >&2; exit 2
  fi
done
for port in "$port_a" "$port_b"; do
  [[ -z "$(ss -H -ltn "sport = :$port")" ]] || { echo "Fixture port already in use" >&2; exit 2; }
done
base=$(mktemp -d /var/lib/trainer-identity-rehearsal.XXXXXXXX)
cleanup() {
  systemctl stop "$unit_a" "$unit_b" >/dev/null 2>&1 || true
  rm -f -- "/etc/systemd/system/$unit_a" "/etc/systemd/system/$unit_b"
  systemctl daemon-reload >/dev/null 2>&1 || true
  for user in "$name_a" "$name_b"; do
    if getent passwd "$user" >/dev/null; then userdel "$user" >/dev/null 2>&1 || true; fi
  done
  rm -rf -- "$base"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
chmod 0755 "$base"
for user in "$name_a" "$name_b"; do
  useradd --system --user-group --no-create-home --home-dir /nonexistent --shell /usr/sbin/nologin "$user"
done
uid_a=$(id -u "$name_a")
uid_b=$(id -u "$name_b")
[[ "$uid_a" != "$uid_b" && "$(id -g "$name_a")" != "$(id -g "$name_b")" ]]

# Only an inert synthetic hello probe; no external facilities, credentials or database.
cat > "$base/probe.py" <<'PY'
import os
import sys
from http.server import BaseHTTPRequestHandler, HTTPServer

bad = os.path.exists("unbootable-fixture")
if bad:
    sys.exit(72)
release = open("release-id", encoding="utf-8").read().strip()
marker = os.environ["SYNTHETIC_INSTANCE_MARKER"]
host = "127.0.0.1"
port = int(os.environ["SYNTHETIC_INSTANCE_PORT"])
summary = f"{release}|{marker}|{os.geteuid()}".encode()

class Probe(BaseHTTPRequestHandler):
    def do_GET(self):
        if self.path != "/healthz":
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", "text/plain")
        self.send_header("Content-Length", str(len(summary)))
        self.end_headers()
        self.wfile.write(summary)

    def log_message(self, *_args):
        pass

HTTPServer((host, port), Probe).serve_forever()
PY
chmod 0644 "$base/probe.py"

stage_release() {
  local site="$1" user="$2" release="$3" failure="${4:-good}" dir
  [[ "$release" =~ ^[a-z0-9-]+$ ]]
  dir="$base/$site/releases/$release"
  install -d -o root -g "$user" -m 0750 "$dir"
  install -o root -g "$user" -m 0640 "$base/probe.py" "$dir/probe.py"
  printf '%s\n' "$release" > "$dir/release-id"
  chown root:"$user" "$dir/release-id"
  chmod 0640 "$dir/release-id"
  if [[ "$failure" == broken ]]; then
    touch "$dir/unbootable-fixture"
    chown root:"$user" "$dir/unbootable-fixture"
    chmod 0640 "$dir/unbootable-fixture"
  fi
}

switch_release() {
  local site="$1" target="$2"
  [[ "$target" =~ ^[a-z0-9-]+$ && -f "$base/$site/releases/$target/probe.py" ]]
  ln -s "releases/$target" "$base/$site/.next"
  mv -Tf "$base/$site/.next" "$base/$site/current"
}

setup_site() {
  local site="$1" user="$2" unit="$3" port="$4" release="$5"
  install -d -o root -g "$user" -m 0750 "$base/$site" "$base/$site/releases"
  chmod 0750 "$base/$site" "$base/$site/releases"
  printf 'SYNTHETIC_INSTANCE_MARKER=%s\nSYNTHETIC_INSTANCE_PORT=%s\n' "$site" "$port" >"$base/$site/env"
  chown root:root "$base/$site/env"
  chmod 0600 "$base/$site/env"
  stage_release "$site" "$user" "$release"
  switch_release "$site" "$release"
  cat >"/etc/systemd/system/$unit" <<EOF
[Unit]
Description=Disposable Trainer identity rehearsal ($site)
[Service]
Type=exec
User=$user
Group=$user
EnvironmentFile=$base/$site/env
WorkingDirectory=$base/$site/current
ExecStart=/usr/bin/python3 $base/$site/current/probe.py
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes
RestrictAddressFamilies=AF_INET AF_UNIX
UMask=0077
Restart=no
[Install]
WantedBy=multi-user.target
EOF
  chmod 0644 "/etc/systemd/system/$unit"
}

pid_uid() {
  local pid
  pid=$(systemctl show -p MainPID --value "$1")
  [[ "$pid" =~ ^[1-9][0-9]*$ ]]
  ps -o uid= -p "$pid" | tr -d '[:space:]'
}

probe() {
  curl --noproxy '*' --fail --silent --max-time 1 "http://127.0.0.1:$1/healthz"
}

wait_probe() {
  local port="$1" expected="$2" count
  for count in {1..30}; do
    if [[ "$(probe "$port" || true)" == "$expected" ]]; then return 0; fi
    sleep 0.1
  done
  return 1
}

deploy_candidate() {
  local site="$1" unit="$2" port="$3" candidate="$4" uid="$5" previous
  previous=$(readlink "$base/$site/current")
  previous=${previous#releases/}
  switch_release "$site" "$candidate"
  if systemctl restart "$unit" && wait_probe "$port" "$candidate|$site|$uid"; then return 0; fi
  switch_release "$site" "$previous"
  systemctl restart "$unit" || return 41
  wait_probe "$port" "$previous|$site|$uid" || return 42
  return 40
}

setup_site alpha "$name_a" "$unit_a" "$port_a" alpha-original
setup_site beta "$name_b" "$unit_b" "$port_b" beta-original
systemd-analyze verify "/etc/systemd/system/$unit_a" "/etc/systemd/system/$unit_b"
systemctl daemon-reload
systemctl start "$unit_a" "$unit_b"
wait_probe "$port_a" "alpha-original|alpha|$uid_a"
wait_probe "$port_b" "beta-original|beta|$uid_b"
[[ "$(pid_uid "$unit_a")" == "$uid_a" && "$(pid_uid "$unit_b")" == "$uid_b" ]]
for port in "$port_a" "$port_b"; do
  [[ "$(ss -H -ltn "sport = :$port" | awk '{print $4}')" == "127.0.0.1:$port" ]]
done
echo "PASS two actual systemd processes; separate no-login Unix identities, own synthetic values, loopback listeners only"

pid_a=$(systemctl show -p MainPID --value "$unit_a")
pid_b=$(systemctl show -p MainPID --value "$unit_b")
for spec in "$name_a beta $pid_b" "$name_b alpha $pid_a"; do
  read -r who other foreign_pid <<< "$spec"
  if runuser -u "$who" -- head -c 1 "$base/$other/env" >/dev/null 2>&1 ||
     runuser -u "$who" -- head -c 1 "$base/$other/current/release-id" >/dev/null 2>&1 ||
     runuser -u "$who" -- head -c 1 "/proc/$foreign_pid/environ" >/dev/null 2>&1 ||
     runuser -u "$who" -- touch "$base/$other/releases/cross-write-probe" >/dev/null 2>&1; then
    echo "Cross-identity access was unexpectedly possible" >&2; exit 1
  fi
done
echo "PASS neither identity can read the other's env, release files or process environment or write into its release directory"

stage_release alpha "$name_a" alpha-next
deploy_candidate alpha "$unit_a" "$port_a" alpha-next "$uid_a"
[[ "$(readlink "$base/alpha/current")" == releases/alpha-next ]]
[[ "$(pid_uid "$unit_a")" == "$uid_a" ]]
wait_probe "$port_b" "beta-original|beta|$uid_b"
[[ "$(systemctl show -p MainPID --value "$unit_b")" == "$pid_b" ]]
echo "PASS atomic candidate release/restart retained identity; other instance did not restart"

stage_release alpha "$name_a" alpha-broken broken
code=0
deploy_candidate alpha "$unit_a" "$port_a" alpha-broken "$uid_a" || code=$?
[[ "$code" == 40 && "$(readlink "$base/alpha/current")" == releases/alpha-next ]]
wait_probe "$port_a" "alpha-next|alpha|$uid_a"
[[ "$(pid_uid "$unit_a")" == "$uid_a" ]]
wait_probe "$port_b" "beta-original|beta|$uid_b"
[[ "$(systemctl show -p MainPID --value "$unit_b")" == "$pid_b" ]]
echo "PASS deliberate candidate start failure rolled back to last healthy release/identity; other instance unchanged"
