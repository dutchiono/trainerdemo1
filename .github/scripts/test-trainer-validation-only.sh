#!/usr/bin/env bash
# Verify that the legacy CI workflow cannot change the production service or schema.
set -euo pipefail
workflow=.github/workflows/trainer-app.yml
test -f "$workflow"
jobs=$(awk '/^jobs:/{active=1;next} active && /^[^[:space:]#]/{active=0} active && /^  [A-Za-z0-9_-]+:$/{print $1}' "$workflow")
[[ "$jobs" == 'validate:' ]] || { echo "Trainer app must be validation-only." >&2; exit 1; }
if grep -Ein '(^[[:space:]]*environment:|secrets\.|deploy-jontrainer|(^|[[:space:]])s(c|f)tp[[:space:]]|(^|[[:space:]])ssh[[:space:]]|prisma[[:space:]]+db[[:space:]]+push)' "$workflow"; then
  echo "Production transport or a schema mutation is not allowed in Trainer CI." >&2
  exit 1
fi
printf 'PASS: Trainer main and PR workflow only validates; no deployment or schema mutation.\n'
