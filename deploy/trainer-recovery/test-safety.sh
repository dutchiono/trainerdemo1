#!/usr/bin/env bash
# Real age, mock pg_dump only. No PostgreSQL listening sockets or network.
set -euo pipefail
umask 077
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
t=$(mktemp -d /tmp/trainer-safety.XXXXXXXX)
trap 'rm -rf -- "$t"' EXIT
mkdir -m 700 "$t/bin" "$t/out" "$t/drill"
printf '#!/usr/bin/env bash\n[[ $* != *fail_db* ]] || { printf partial; exit 7; }\nprintf "synthetic archive bytes"\n' > "$t/bin/pg_dump"
chmod 700 "$t/bin/pg_dump"
for x in initdb pg_ctl pg_restore createdb psql; do
  printf '#!/usr/bin/env bash\nprintf touched > %q\nexit 99\n' "$t/unexpected-postgres" > "$t/bin/$x"
  chmod 700 "$t/bin/$x"
done
export PATH="$t/bin:$PATH"
age-keygen -o "$t/key" 2>/dev/null
age-keygen -o "$t/wrong" 2>/dev/null
recipient=$(age-keygen -y "$t/key")
target="$t/out/demo.pgcustom.age"
receipt=$(./backup.sh synthetic "$recipient" "$target")
digest=${receipt##* }
read -r actual _ < <(sha256sum "$target")
[[ $actual == "$digest" && $(stat -c '%a' "$target") == 600 ]]
[[ $(age --decrypt --identity "$t/key" "$target") == 'synthetic archive bytes' ]]
expect_failure() { if "$@" > /dev/null 2>&1; then exit 1; fi; }
expect_failure ./backup.sh fail_db "$recipient" "$t/out/fail.pgcustom.age"
[[ ! -e $t/out/fail.pgcustom.age ]]
expect_failure ./backup.sh synthetic "$recipient" "$target"
ln -s "$target" "$t/out/link.pgcustom.age"
expect_failure ./backup.sh synthetic "$recipient" "$t/out/link.pgcustom.age"
expect_failure ./restore-drill.sh "$target" "$digest" "$t/wrong" trainer_restore_demo "$t/drill"
expect_failure ./restore-drill.sh "$target" "$digest" "$t/key" trainer_production "$t/drill"
printf bogus >> "$target"
expect_failure ./restore-drill.sh "$target" "$digest" "$t/key" trainer_restore_demo "$t/drill"
read -r actual _ < <(sha256sum "$target")
expect_failure ./restore-drill.sh "$target" "$actual" "$t/key" trainer_restore_demo "$t/drill"
[[ ! -e $t/unexpected-postgres && -z $(ls -A -- "$t/drill") ]]
printf 'PASS: real age encryption/authentication, independent checksum, invalid drill targets, wrong key/tamper block before PostgreSQL, no output on failed dump, and no overwrite.\n'
