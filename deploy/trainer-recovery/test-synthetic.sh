#!/usr/bin/env bash
# Never points at a real database or handles real records. Requires local tools.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
t=$(mktemp -d /tmp/trainer-synthetic.XXXXXXXX)
bin=$PATH
clean() { env -i PATH="$bin" HOME="$t" LC_ALL=C "$@"; }
cleanup() {
  if [[ -f $t/source/postmaster.pid ]]; then
    clean pg_ctl -D "$t/source" -m fast -w stop >/dev/null 2>&1 || return 1
  fi
  rm -rf -- "$t"
}
trap cleanup EXIT
unset PGDATABASE PGHOST PGHOSTADDR PGUSER PGPORT PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSFILE PGPASSWORD
for tool in age age-keygen initdb pg_ctl psql createdb pg_restore pg_dump; do command -v "$tool" >/dev/null; done
mkdir -m 0700 -- "$t/socket" "$t/stage" "$t/drills"
clean initdb -D "$t/source" --username=source_owner --auth-local=trust --auth-host=reject --no-instructions >/dev/null
printf "\nlisten_addresses = ''\nport = 55438\nunix_socket_directories = '%s'\n" "$t/socket" >> "$t/source/postgresql.conf"
clean pg_ctl -D "$t/source" -l "$t/source.log" -w start >/dev/null || { cat "$t/source.log" >&2; exit 1; }
export PGHOST="$t/socket" PGPORT=55438 PGUSER=source_owner
createdb trainer_synthetic
psql -X -v ON_ERROR_STOP=1 -q --dbname=trainer_synthetic <<'SQL'
CREATE TABLE "Organization" (id text PRIMARY KEY);
CREATE TABLE "Client" (id text PRIMARY KEY REFERENCES "Organization"(id));
CREATE TABLE "User" (id text PRIMARY KEY);
INSERT INTO "Organization" VALUES ('fictional-data-proof');
INSERT INTO "Client" VALUES ('fictional-data-proof');
INSERT INTO "User" VALUES ('fictional-data-proof');
SQL
age-keygen -o "$t/identity.agekey" 2>/dev/null
age-keygen -o "$t/wrong.agekey" 2>/dev/null
recipient=$(age-keygen -y "$t/identity.agekey")
archive="$t/stage/synthetic.pgcustom.age"
receipt=$(./backup.sh trainer_synthetic "$recipient" "$archive")
digest=${receipt##* }
[[ ${#digest} == 64 && $(stat -c '%a' -- "$archive") == 600 ]]
grep -aq '^age-encryption.org/v1' "$archive"
if grep -aq 'fictional-data-proof' "$archive"; then echo 'Plaintext leaked' >&2; exit 1; fi
if ./backup.sh trainer_synthetic "$recipient" "$archive" >/dev/null 2>&1; then exit 1; fi
if ./backup.sh trainer_absent "$recipient" "$t/stage/missing.pgcustom.age" >/dev/null 2>&1; then exit 1; fi
[[ ! -e $t/stage/missing.pgcustom.age ]]
./restore-drill.sh "$archive" "$digest" "$t/identity.agekey" trainer_restore_fixture "$t/drills"
[[ -z $(ls -A -- "$t/drills") ]]
# Check the archive contains a known synthetic row, without writing a plaintext dump.
age --decrypt --identity "$t/identity.agekey" "$archive" | pg_restore --data-only --file=- | grep 'fictional-data-proof' >/dev/null
expect_failure() { if "$@" >/dev/null 2>&1; then echo 'Expected test failure' >&2; exit 1; fi; }
expect_failure ./restore-drill.sh "$archive" "$digest" "$t/wrong.agekey" trainer_restore_fixture "$t/drills"
expect_failure ./restore-drill.sh "$archive" "$digest" "$t/identity.agekey" trainer_synthetic "$t/drills"
printf 'tamper' >> "$archive"
expect_failure ./restore-drill.sh "$archive" "$digest" "$t/identity.agekey" trainer_restore_fixture "$t/drills"
# Even with a fresh outer hash, age must reject modified ciphertext.
new=$(sha256sum < "$archive"); new=${new%% *}
expect_failure ./restore-drill.sh "$archive" "$new" "$t/identity.agekey" trainer_restore_fixture "$t/drills"
[[ -z $(ls -A -- "$t/drills") ]]
printf 'PASS: real PostgreSQL to age to disposable DB; archived synthetic row, wrong key, tamper, no overwrite, failed-dump no artifact, non-scratch refusal, cleanup.\n'
