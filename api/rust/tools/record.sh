#!/bin/sh
# Records the Node api into api/rust/app-cases/ (generated, not committed). Run from api/.
# The flows are cases.jsonl plus one file per work package, rust/tools/cases/<area>.jsonl.
set -e
. rust/tools/env.sh
inputs="$(mktemp)"
trap 'rm -f "$inputs"' EXIT
cat rust/tools/cases.jsonl > "$inputs"
for f in rust/tools/cases/*.jsonl; do
  [ -e "$f" ] && cat "$f" >> "$inputs"
done
rust-anything app record . --http --ready "GET /api/health" \
  --fresh rust/tools/seed-data \
  --db-dump "node rust/tools/dump-data.mjs" \
  --inputs "$inputs" \
  --normalize timestamps --normalize uuids \
  --normalize 'cookie=gymsid=[A-Za-z0-9_.:-]+' --normalize 'wid=[0-9a-f]{16}' \
  -- node server.js
