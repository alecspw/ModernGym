#!/bin/sh
# Records the Node api into api/rust/app-cases/ (generated, not committed). Run from api/.
set -e
. rust/tools/env.sh
rust-anything app record . --http --ready "GET /api/health" \
  --fresh rust/tools/seed-data \
  --db-dump "node rust/tools/dump-data.mjs" \
  --inputs rust/tools/cases.jsonl \
  --normalize timestamps --normalize uuids \
  --normalize 'cookie=gymsid=[A-Za-z0-9_.:-]+' --normalize 'wid=[0-9a-f]{16}' \
  -- node server.js
