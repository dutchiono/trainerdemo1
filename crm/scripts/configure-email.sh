#!/usr/bin/env bash
set -euo pipefail

# Keep the generated .env private (it holds API keys).
umask 077

# Idempotently configure Resend email delivery in crm/.env.
# Values may be passed as positional arguments or exported as environment
# variables (positional wins). Missing values are skipped, never guessed.
#
#   ./scripts/configure-email.sh [RESEND_API_KEY] [RESEND_FROM_EMAIL] [TRAINER_ALERT_EMAIL]
#
# Secrets are never echoed; only the key names that were written are printed.

script_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
env_file="${ENV_FILE:-$script_dir/../.env}"

api_key="${1:-${RESEND_API_KEY:-}}"
from_email="${2:-${RESEND_FROM_EMAIL:-}}"
alert_email="${3:-${TRAINER_ALERT_EMAIL:-}}"

# Replace an existing KEY=... line in place, or append it when absent.
# The value travels through ENVIRON so quotes, spaces, < > and & stay literal.
upsert() {
  local key="$1" value="$2" escaped line
  if [[ -z "$value" ]]; then
    printf 'skip %s (no value provided)\n' "$key"
    return
  fi

  escaped=${value//\\/\\\\}
  escaped=${escaped//\"/\\\"}
  line="$key=\"$escaped\""

  touch "$env_file"
  KEY="$key" LINE="$line" awk '
    BEGIN { key = ENVIRON["KEY"]; line = ENVIRON["LINE"]; found = 0 }
    index($0, key "=") == 1 { print line; found = 1; next }
    { print }
    END { if (!found) print line }
  ' "$env_file" > "$env_file.tmp"
  mv "$env_file.tmp" "$env_file"

  printf 'wrote %s\n' "$key"
}

upsert RESEND_API_KEY "$api_key"
upsert RESEND_FROM_EMAIL "$from_email"
upsert TRAINER_ALERT_EMAIL "$alert_email"

printf 'email configuration updated in %s\n' "$env_file"
