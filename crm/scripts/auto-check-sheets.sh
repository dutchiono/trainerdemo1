#!/usr/bin/env bash
set -euo pipefail
cd /srv/miono/apps/jontrainer/current
set -a
source ./.env
set +a
printf 'header = "authorization: Bearer %s"\n' "$SYNC_CRON_SECRET" | curl -fsS -X POST -K - http://127.0.0.1:3015/api/data-sync/auto-check >/dev/null
