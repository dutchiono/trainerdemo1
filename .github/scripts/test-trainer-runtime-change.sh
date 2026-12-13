#!/usr/bin/env bash
set -euo pipefail
script=$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)/trainer-runtime-change.sh
s=$(mktemp -d); trap 'rm -rf -- "$s"' EXIT
cd "$s"
git init -q
git config user.name Fixture
git config user.email fixture@example.invalid
commit(){ git add -A && git commit -qm "$1" && git rev-parse HEAD; }
mkdir -p crm/src crm/docs docs deploy
printf old > crm/src/index.ts
printf readme > crm/README.md
base=$(commit base)
printf docs > crm/docs/INVITE-ONLY-PILOT.md
printf notes > crm/README.md
printf ops > deploy/runbook.md
printf note > docs/README.md
docs=$(commit docs)
[[ $(bash "$script" "$base" "$docs") == false ]]
[[ $(bash "$script" "$docs" "$docs") == false ]]
printf new >> crm/src/index.ts
app=$(commit app)
[[ $(bash "$script" "$docs" "$app") == true ]]
[[ $(bash "$script" "$base" "$app") == true ]]
mv crm/src/index.ts crm/docs/replaced.md
move_out=$(commit move-out)
[[ $(bash "$script" "$app" "$move_out") == true ]]
mv crm/docs/replaced.md crm/src/index.ts
move_in=$(commit move-in)
[[ $(bash "$script" "$move_out" "$move_in") == true ]]
printf article > 'crm/src/Render notes.md'
rendered=$(commit app-markdown)
[[ $(bash "$script" "$move_in" "$rendered") == true ]]
rm crm/src/index.ts
remove=$(commit delete)
[[ $(bash "$script" "$rendered" "$remove") == true ]]
refuses(){ if bash "$script" "$@" >/dev/null 2>&1; then exit 1; fi; }
refuses HEAD "$remove"
refuses 0000000000000000000000000000000000000000 "$remove"
refuses ffffffffffffffffffffffffffffffffffffffff "$remove"
refuses "$remove" "$base"
printf 'PASS: docs-only/no-op do not deploy; app edits, source deletions and moves deploy; bad or divergent ranges fail closed.\n'
