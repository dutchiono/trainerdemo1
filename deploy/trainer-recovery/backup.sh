#!/usr/bin/env bash
# Read one PostgreSQL database to a locally staged, age-encrypted archive.
set -euo pipefail
umask 077
die() { printf 'Backup: %s\n' "$*" >&2; exit 1; }
(( $# == 3 )) || die 'Usage: backup.sh DB_NAME AGE_PUBLIC_RECIPIENT /private/staging/unique.pgcustom.age'
db=$1 recipient=$2 target=$3
[[ $db =~ ^[A-Za-z_][A-Za-z_0-9-]{0,62}$ ]] || die 'Use a bare database name. Keep connection details in PG* and a private PGPASSFILE.'
[[ $recipient =~ ^age1[0-9a-z]{58}$ ]] || die 'Require a native age public recipient, not a private key or passphrase.'
[[ $target == /*.pgcustom.age && ! -e $target && ! -L $target ]] || die 'Require an unused absolute .pgcustom.age output path.'
parent=$(dirname -- "$target")
[[ -d $parent && ! -L $parent && -O $parent ]] || die 'Use a staging directory owned by this operator.'
mode=$(stat -c '%a' -- "$parent")
(( (8#$mode & 0077) == 0 )) || die 'Use a private (0700) staging directory.'
for tool in age pg_dump sha256sum; do command -v "$tool" >/dev/null || die "Missing $tool."; done
tmp=$(mktemp -- "$parent/.trainer-ciphertext.XXXXXXXX")
trap 'rm -f -- "$tmp"' EXIT
# pg_dump writes to a pipe only. pipefail prevents a failed dump from publishing even a valid age envelope.
pg_dump --no-password --format=custom --no-owner --no-acl --dbname="$db" |
  age --encrypt --recipient "$recipient" > "$tmp"
[[ -s $tmp ]] || die 'Ciphertext is empty.'
sum=$(sha256sum < "$tmp")
sum=${sum%% *}
# Same filesystem; hard link is atomic and cannot replace a file or follow an existing output symlink.
ln -T -- "$tmp" "$target" || die 'Could not publish without overwriting; keep the existing backup.'
printf 'SHA256 %s\n' "$sum"
