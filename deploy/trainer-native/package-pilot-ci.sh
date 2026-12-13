#!/usr/bin/env bash
set -euo pipefail
umask 022
[[ "$SOURCE_SHA" =~ ^[a-f0-9]{40}$ && "$HEAD_SHA" =~ ^[a-f0-9]{40}$ && "$BASE_SHA" =~ ^[a-f0-9]{40}$ ]]
[[ "$(git rev-parse HEAD)" == "$SOURCE_SHA" ]]
case "$EVENT_NAME" in
  push) [[ "$GITHUB_REF" == refs/heads/dot/trainer-pilot-activation && "$HEAD_SHA" == "$SOURCE_SHA" ]];;
  pull_request) [[ "$GITHUB_BASE_REF" == dot/trainer-pilot-activation ]];;
  *) exit 2;;
esac
# Refuse commonly named tracked credential files before building.
if git ls-tree -r --name-only "$SOURCE_SHA" -- crm \
    | grep -E '(^|/)(\.npmrc|\.env(\.[^.]+)?|[^/]+\.(pem|key))$' \
    | grep -Ev '(^|/)\.env\.example$' >/dev/null; then
  echo 'Unexpected sensitive file path in CRM source.'
  exit 2
fi
work=$(mktemp -d)
pid=''
cleanup() {
  if [[ -n "$pid" ]]; then kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; fi
  rm -rf -- "$work"
}
trap cleanup EXIT
out=$PWD/out-trainer-package
mkdir -m 700 "$out" "$work/runtime" "$work/extracted"
git archive --format=tar "$SOURCE_SHA" -- crm | gzip -n -1 > "$out/source.tar.gz"

# Fixed nonsecret test-only inputs. No listening DB; no schema or credential writes.
export DATABASE_URL='postgresql://fixture:unused@127.0.0.1:9/fixture'
export NEXTAUTH_URL='http://127.0.0.1:3124'
export NEXTAUTH_SECRET='ci-only-synthetic-not-a-service-credential'
export TRAINER_SIGNUP_MODE='invite-only'
(
  cd crm
  npm ci
  npm exec -- prisma generate --config prisma7.config.ts
  npx tsx --test src/lib/program-phases.test.ts src/lib/workout-history.test.ts
  npm run build
)
mv crm/.next crm/node_modules "$work/runtime/"
cp -a crm/public crm/package.json crm/package-lock.json crm/next.config.ts crm/prisma7.config.ts "$work/runtime/"
mkdir "$work/runtime/prisma"
cp crm/prisma/schema.prisma "$work/runtime/prisma/"
rm -rf -- "$work/runtime/.next/cache"
find "$work/runtime" -type f \( -name '.npmrc' -o -name '.env' -o -name '.env.*' \) -delete
[[ -s "$work/runtime/.next/BUILD_ID" && -s "$work/runtime/node_modules/next/dist/bin/next" ]]
build=$(<"$work/runtime/.next/BUILD_ID")
[[ "$build" =~ ^[A-Za-z0-9_-]{10,64}$ ]]
# Store source and built bundle separately and boot the extracted compressed artifact.
tar --sort=name --owner=0 --group=0 --numeric-owner -C "$work/runtime" -cf - . \
  | gzip -n -1 > "$out/runtime.tar.gz"
tar -xzf "$out/runtime.tar.gz" -C "$work/extracted"
(
  cd "$work/extracted"
  exec node node_modules/next/dist/bin/next start --hostname 127.0.0.1 --port 3124
) >"$work/smoke.log" 2>&1 &
pid=$!
for _ in $(seq 1 45); do
  if curl -fsS --max-time 2 --output "$work/auth.json" http://127.0.0.1:3124/api/auth/providers; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then echo 'Extracted runtime stopped before health verified.'; exit 1; fi
  sleep 1
done
python3 -c 'import json,sys; assert "credentials" in json.load(open(sys.argv[1]))' "$work/auth.json"
asset=$(find "$work/extracted/.next/static/" -type f -name '*.js' -print -quit)
[[ -n "$asset" ]]
relative=${asset#"$work/extracted/.next/"}
curl -fsS --max-time 5 --output "$work/asset.js" "http://127.0.0.1:3124/_next/$relative"
cmp -- "$work/asset.js" "$asset"
(
  cd "$out"
  sha256sum source.tar.gz runtime.tar.gz > SHA256SUMS
  sha256sum -c SHA256SUMS
)
python3 - "$out" "$EVENT_NAME" "$SOURCE_SHA" "$HEAD_SHA" "$BASE_SHA" "$build" "$relative" "$asset" <<'PY'
import hashlib,json,sys
from pathlib import Path
out,event,source,head,base,build,asset,path = sys.argv[1:]
Path(out,"BUILD.json").write_text(json.dumps({"event":event,"source_sha":source,
    "head_sha":head,"base_sha":base,"build_id":build,"asset_route":"/_next/"+asset,
    "asset_sha256":hashlib.sha256(Path(path).read_bytes()).hexdigest(),
    "fixture":"private-loopback-extracted","deployment":False},sort_keys=True)+"\n")
PY
