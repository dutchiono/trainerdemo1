#!/usr/bin/env bash
# One-shot drill only: a new private cluster and an explicitly named scratch DB.
set -euo pipefail
umask 077
die() { printf 'Restore drill: %s\n' "$*" >&2; exit 1; }
(( $# == 5 )) || die 'Usage: restore-drill.sh /private/file.pgcustom.age SHA256 /private/age-identity trainer_restore_YYYYMMDD /private/empty-work-parent'
backup=$1 expected=$2 identity=$3 database=$4 parent=$5
[[ $database =~ ^trainer_restore_[a-z0-9_]{1,40}$ ]] || die 'Use an explicitly named trainer_restore_* disposable database.'
[[ $expected =~ ^[0-9a-f]{64}$ ]] || die 'An independently recorded SHA-256 is required.'
[[ $backup == /*.pgcustom.age && -f $backup && ! -L $backup ]] || die 'Use a regular encrypted backup file.'
[[ $identity == /* && -f $identity && ! -L $identity && -O $identity ]] || die 'Use a private identity file owned by this operator.'
imode=$(stat -c '%a' -- "$identity"); (( (8#$imode & 0077) == 0 )) || die 'The age identity must be owner-only.'
[[ $parent == /* && -d $parent && ! -L $parent && -O $parent ]] || die 'Require a private staging parent owned by this operator.'
pmode=$(stat -c '%a' -- "$parent"); (( (8#$pmode & 0077) == 0 )) || die 'Staging parent must be mode 0700.'
(( EUID > 0 )) || die 'Run as a non-root operator on a separate drill host.'
for tool in age sha256sum initdb pg_ctl pg_restore createdb psql; do command -v "$tool" >/dev/null || die "Missing $tool."; done
scratch=$(mktemp -d -- "$parent/trainer-restore.XXXXXXXX")
socket="$scratch/socket"
mkdir -m 700 -- "$socket" "$scratch/home"
# PostgreSQL can only listen on this new unix socket; command runners discard all inherited PG*/HOME state.
clean() { env -i PATH="$PATH" HOME="$scratch/home" LC_ALL=C "$@"; }
pg() { clean "$1" -h "$socket" -p 55439 -U drill_owner "${@:2}"; }
cleanup() {
  if [[ -s $scratch/db/postmaster.pid ]]; then
    clean pg_ctl -D "$scratch/db" -m fast -w stop >/dev/null 2>&1 || {
      printf 'Scratch cluster could not be stopped; retained private path for operator cleanup.\n' >&2
      return 1
    }
  fi
  rm -rf -- "$scratch"
}
trap cleanup EXIT
# Stage a private CIPHERTEXT copy; authenticate the same bytes used for restoration.
cp --no-preserve=mode,ownership -- "$backup" "$scratch/archive.age"
backup="$scratch/archive.age"
actual=$(sha256sum < "$backup"); actual=${actual%% *}
[[ $actual == "$expected" ]] || die 'Ciphertext SHA-256 mismatch; no restore started.'
age --decrypt --identity "$identity" "$backup" > /dev/null
clean initdb -D "$scratch/db" --username=drill_owner --auth-local=trust --auth-host=reject --no-instructions >/dev/null
# Use -c by appending a generated config file, so pg_ctl options need no shell interpolation.
# PostgreSQL single-quote path escaping is handled by denying separators inside this private scratch parent.
[[ $socket != *"'"* && $socket != *"\\"* && $socket != *$'\n'* && $socket != *$'\r'* && $socket != *,* ]] || die 'Unsupported scratch socket path.'
printf "\nlisten_addresses = ''\nport = 55439\nunix_socket_directories = '%s'\nunix_socket_permissions = 0700\n" "$socket" >> "$scratch/db/postgresql.conf"
clean pg_ctl -D "$scratch/db" -l "$scratch/postgres.log" -w start >/dev/null
pg createdb --template=template0 "$database"
# Name cannot be a DSN; host cannot fall back to a production socket. Do not use --create or --clean.
age --decrypt --identity "$identity" "$backup" |
  pg pg_restore --dbname="$database" --no-owner --no-acl --single-transaction --exit-on-error
# Assert core schema, not customer rows or PII.
for table in Organization Client User; do
  result=$(pg psql --no-psqlrc --quiet --tuples-only --no-align --set=ON_ERROR_STOP=1 --dbname="$database" \
    --command="SELECT to_regclass('public.\"$table\"') IS NOT NULL")
  [[ $result == t ]] || die "Required Trainer table missing: $table."
done
cleanup
trap - EXIT
printf 'Restore drill passed: authenticated archive, restored disposable DB, checked core Trainer tables, and removed scratch cluster.\n'
