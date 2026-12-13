#!/usr/bin/env bash
set -euo pipefail
[[ "$GITHUB_ACTIONS" == true && "$RUNNER_ENVIRONMENT" == github-hosted && "$EUID" == 0 ]]
[[ "$1" == "$RUNNER_TEMP/trainer-proven-stage" && -d "$1/trainer-stage-native" ]]
# unshare must already have made a new mount and network namespace; refuse otherwise.
[[ "$(readlink /proc/self/ns/net)" != "$(readlink /proc/1/ns/net)" ]]
[[ "$(readlink /proc/self/ns/mnt)" != "$(readlink /proc/1/ns/mnt)" ]]
mount --make-rprivate /
mount -t tmpfs tmpfs /srv
mkdir -m 755 /srv/miono
mount --bind "$1" /srv/miono
chown -hR root:root /srv/miono
stage=/srv/miono/trainer-stage-native
chmod 755 /srv/miono "$stage"
ip link set lo up
[[ "$(ip -o link | wc -l)" == 1 && "$(ip -o link | awk -F ': ' '{print $2}')" == lo ]]
[[ "$(/usr/bin/node --version)" == v22.22.1 ]]
mkdir -m 750 "$stage/fixture-projected-credential"
chgrp nogroup "$stage/fixture-projected-credential"
cat > "$stage/fixture-projected-credential/trainer.env" <<'EOF'
DATABASE_URL=postgresql://trainer_stage_runtime:fixture@127.0.0.1:5432/trainer_pilot_06574e?schema=public
TRAINER_SIGNUP_MODE=invite-only
NEXTAUTH_URL=https://delocotraining-staging.miono.live
NEXTAUTH_SECRET=fixture-only-no-live-secret-deployment
EOF
chgrp nogroup "$stage/fixture-projected-credential/trainer.env"
chmod 640 "$stage/fixture-projected-credential/trainer.env"
# Deliberately no database process/listener; auth provider discovery must not access database.
[[ -z "$(ss -Hltn 'sport = :5432')" ]]
runuser -u nobody -- env -i CREDENTIALS_DIRECTORY="$stage/fixture-projected-credential" \
  /usr/bin/node "$stage/trainer-stage-native.mjs" "$stage/fixture-projected-credential/trainer.env" \
  > "$stage/launcher.fixture.log" 2>&1 &
pid=$!
trap 'kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true' EXIT
for _ in $(seq 1 50); do
  if curl -fsS --noproxy '*' --max-time 2 http://127.0.0.1:3016/api/auth/providers >"$stage/providers.fixture.json" 2>/dev/null; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then echo 'Exact stage launcher exited before fixture health'; exit 1; fi
  sleep 1
done
python3 -c 'import json,sys; assert "credentials" in json.load(open(sys.argv[1]))' "$stage/providers.fixture.json"
curl -fsS --noproxy '*' --max-time 4 http://127.0.0.1:3016/_next/static/chunks/1n-d78r-wto15.js > "$stage/asset.fixture.js"
printf '034ec5c5ea53ca6ecdfb4e1439fb156b8f76f4c948ff9b6572734a4f54059e59  %s\n' "$stage/asset.fixture.js" | sha256sum -c -
[[ "$(ss -Hltn 'sport = :3016' | awk '{print $4}')" == 127.0.0.1:3016 ]]
echo 'Exact Node 22.22.1 stage launcher and pilot compiled artifact passed loopback auth and byte-matched asset, outside live hosting.'
