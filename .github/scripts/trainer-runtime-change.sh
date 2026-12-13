#!/usr/bin/env bash
# Print exactly true/false for the packaged app. Comparison errors never become deployable.
set -euo pipefail
(( $# == 2 )) || { echo 'Require exact before and after commit hashes.' >&2; exit 2; }
before=$1 after=$2
for sha in "$before" "$after"; do
  [[ $sha =~ ^[0-9a-f]{40}$ && $sha != 0000000000000000000000000000000000000000 ]] || {
    echo 'Cannot classify a missing or malformed commit.' >&2; exit 2;
  }
  git cat-file -e "$sha^{commit}" 2>/dev/null || { echo 'Cannot classify unavailable commit history.' >&2; exit 2; }
done
# For an existing protected main, a non-fast-forward update needs review, not automated release.
if ! git merge-base --is-ancestor "$before" "$after"; then
  echo 'Cannot classify a non-fast-forward deployment range.' >&2
  exit 2
fi
if git diff --quiet --no-renames "$before" "$after" -- \
  ':(top,glob)crm/**' ':(top,glob,exclude)crm/docs/**' \
  ':(top,exclude)crm/README.md'; then
  printf 'false\n'
else
  rc=$?
  if (( rc == 1 )); then printf 'true\n'; else exit "$rc"; fi
fi
