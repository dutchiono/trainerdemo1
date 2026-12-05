#!/usr/bin/env bash
set -euo pipefail

target="${1:-}"
archive="${2:-}"
case "$target" in
  production)
    app_root="/srv/miono/apps/jontrainer"
    process_name="jontrainer-crm"
    port="3015"
    ;;
  staging)
    app_root="/srv/miono/apps/jontrainer-staging"
    process_name="jontrainer-staging"
    port="3016"
    ;;
  *)
    echo "Usage: deploy-release.sh production|staging /absolute/release.tar.gz" >&2
    exit 2
    ;;
esac

test -f "$archive"
mkdir -p "$app_root/releases" "$app_root/shared"
if [ ! -f "$app_root/shared/.env" ]; then
  echo "$app_root/shared/.env is not configured" >&2
  exit 3
fi

release="$app_root/releases/$(date +%Y%m%d%H%M%S)-${GITHUB_SHA:-manual}"
mkdir -p "$release"
tar -xzf "$archive" -C "$release"
cp "$app_root/shared/.env" "$release/.env"

cd "$release"
npm ci
npx prisma generate
npx prisma db push
npm run build

ln -sfn "$release" "$app_root/current"
if pm2 describe "$process_name" >/dev/null 2>&1; then
  pm2 restart "$process_name" --update-env
else
  cd "$app_root/current"
  pm2 start node_modules/next/dist/bin/next --name "$process_name" -- start -H 127.0.0.1 -p "$port"
  pm2 save
fi

sleep 2
curl -fsS "http://127.0.0.1:$port/" >/dev/null
echo "$target deployed to $release"
