#!/usr/bin/env bash
set -Eeuo pipefail
trap 'printf "fixture setup failed at line %s\\n" "$LINENO" >&2' ERR
umask 077
bind=${1:-127.0.0.1}
proof=${2:?empty private evidence directory required}
approval=${3:-}
[[ $# -le 3 && "$proof" == /* && -d "$proof" && ! -L "$proof" ]]
[[ "$(stat -c '%a:%u' -- "$proof")" == "700:$(id -u)" && -z "$(find "$proof" -mindepth 1 -print -quit)" ]]
[[ "$bind" =~ ^([0-9]{1,3}\.){3}[0-9]{1,3}$ ]]
IFS=. read -r a b c d <<< "$bind"
for octet in "$a" "$b" "$c" "$d"; do
  [[ "$octet" == 0 || "$octet" == "${octet#0}" ]] && ((10#$octet <= 255)) || exit 2
done
if [[ "$bind" != 127.0.0.1 ]]; then
  [[ "$approval" == --approved-private-lan ]] || { echo 'Private-device binding requires explicit approval' >&2; exit 2; }
  [[ "$a" == 10 || "$a" == 192 && "$b" == 168 || "$a" == 172 && "$b" -ge 16 && "$b" -le 31 ]] || exit 2
fi
crm=$(realpath -- "$(dirname -- "${BASH_SOURCE[0]}")/../..")
[[ -r "$crm/.next/BUILD_ID" && -x "$crm/node_modules/.bin/next" && -r "$crm/src/generated/prisma/client.ts" ]]
[[ -z "$(find "$crm" -maxdepth 1 -type f \( -name '.env' -o -name '.env.*' \) ! -name '.env.example' -print -quit)" ]]
for tool in docker node openssl curl timeout; do command -v "$tool" >/dev/null; done
scratch=$(mktemp -d /tmp/trainer-phone.XXXXXXXX)
name=${scratch##*/}
db="$name-db"
app="$name-app"
bridge="$name-bridge"
app_id=
db_id=
bridge_id=
proxy=
cleanup() {
  local rc=$?
  trap - EXIT
  [[ -z "${proxy:-}" ]] || { kill "$proxy" 2>/dev/null || :; wait "$proxy" 2>/dev/null || :; }
  # Only these independently recorded newly created container IDs are removed.
  for id in "$bridge_id" "$app_id" "$db_id"; do
    [[ -z "$id" ]] || docker rm -fv "$id" >/dev/null 2>&1 || rc=1
  done
  for name in "$bridge" "$app" "$db"; do
    if docker inspect "$name" >/dev/null 2>&1; then rc=1; fi
  done
  rm -rf -- "$scratch"
  rm -f -- "$proof/accounts.txt" "$proof/fixture-ca.crt" "$proof/url.txt" "$proof/ready"
  if [[ "$rc" == 0 || "$rc" == 143 ]]; then
    echo 'fixture containers, synthetic DB, private keys and operation credentials removed' >"$proof/teardown.txt"
  else
    echo 'setup or teardown failed; no verification claimed' >"$proof/teardown.txt"
  fi
  exit "$rc"
}
trap cleanup EXIT
trap 'exit 143' TERM
trap 'exit 130' INT
mkdir -m 700 "$scratch/socket"
authority="$bind:3443"
password=$(openssl rand -hex 20)
auth_secret=$(openssl rand -hex 32)
printf '%s\n' "NEXTAUTH_URL=https://$authority" "APP_URL=https://$authority" "NEXTAUTH_SECRET=$auth_secret" \
  'TRAINER_SIGNUP_MODE=invite-only' 'NEXT_TELEMETRY_DISABLED=1' 'CHECKPOINT_DISABLE=1' \
  'DATABASE_URL=postgresql://trainer_phone:synthetic-only@127.0.0.1:5432/trainer_phone' \
  "SYNTHETIC_PASSWORD=$password" >"$scratch/synthetic.env"
unset auth_secret
openssl req -x509 -newkey rsa:2048 -nodes -days 1 -sha256 -subj '/CN=Disposable Trainer Phone QA' \
  -addext 'basicConstraints=critical,CA:TRUE,pathlen:0' -addext 'keyUsage=critical,keyCertSign,cRLSign' \
  -keyout "$scratch/ca.key" -out "$proof/fixture-ca.crt" >/dev/null 2>&1
openssl req -new -newkey rsa:2048 -nodes -subj '/CN=Trainer private HTTPS QA' \
  -keyout "$scratch/leaf.key" -out "$scratch/leaf.csr" >/dev/null 2>&1
printf '%s\n' "subjectAltName=IP:$bind" 'extendedKeyUsage=serverAuth' >"$scratch/leaf.ext"
openssl x509 -req -in "$scratch/leaf.csr" -CA "$proof/fixture-ca.crt" -CAkey "$scratch/ca.key" -CAcreateserial \
  -days 1 -sha256 -extfile "$scratch/leaf.ext" -out "$scratch/leaf.crt" >/dev/null 2>&1
rm -f -- "$scratch/ca.key" "$proof/fixture-ca.srl"
docker image inspect postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9 node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 >/dev/null
db_id=$(docker run --pull never --detach --rm --name "$db" --network none --tmpfs /var/lib/postgresql/data:rw,noexec,nosuid,size=512m \
  -e POSTGRES_USER=trainer_phone -e POSTGRES_DB=trainer_phone -e POSTGRES_PASSWORD=synthetic-only postgres:17@sha256:97fb53376be3e4fb1a8a61421daa69dcc3bf2fa39bda3259f5245f9a455af1a9)
[[ "$(docker inspect -f '{{.HostConfig.NetworkMode}}' "$db_id")" == none ]]
ready=0
for i in {1..40}; do
  if docker exec "$db_id" pg_isready -h 127.0.0.1 -U trainer_phone -d trainer_phone >/dev/null; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]]
workdir=(-u "$(id -u):$(id -g)" -w /crm -v "$crm:/crm:ro" --env-file "$scratch/synthetic.env" --network "container:$db_id")
app_id=$(docker run --pull never --detach --rm --name "$app" "${workdir[@]}" node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 sleep 3000)
docker exec "$app_id" node ./node_modules/prisma/build/index.js db push --config prisma7.config.ts >"$scratch/schema.log" 2>&1
docker exec "$app_id" node --import tsx ./scripts/phone-qa/seed.mts >"$scratch/seed.log" 2>&1
docker exec -d "$app_id" node ./node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3121
bridge_id=$(docker run --pull never --detach --rm --name "$bridge" "${workdir[@]}" \
  -v "$scratch/socket:/handoff" node:22-bookworm@sha256:a9d1a8d55c021ed343f07bf360b214da01a663c00e1ea1ab925e64b296611a31 node ./scripts/phone-qa/bridge.mjs bridge /handoff/next.sock "$authority")
timeout --signal=TERM 2700 node "$crm/scripts/phone-qa/bridge.mjs" host "$scratch/socket/next.sock" "$authority" "$scratch/leaf.key" "$scratch/leaf.crt" &
proxy=$!
ready=0
for i in {1..50}; do
  if curl --silent --fail --noproxy '*' --max-time 3 --cacert "$proof/fixture-ca.crt" \
    "https://$authority/api/auth/providers" | grep -q '"credentials"'; then ready=1; break; fi
  sleep 1
done
[[ "$ready" == 1 ]]
printf '%s\n' "https://$authority/open" >"$proof/url.txt"
printf '%s\n' 'coach-phone@example.test' 'athlete-phone@example.test' "$password" >"$proof/accounts.txt"
unset password
cat "$crm/.next/BUILD_ID" >"$proof/ready"
wait "$proxy"
