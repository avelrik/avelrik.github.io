#!/bin/bash
# Deploy avelrik-counters. The store is a Durable Object with SQLite, so there is
# no separate database to create: the object and its schema come with the script.
# The migration tag is applied once and carried forward after that; sending
# new_tag again on a redeploy is refused by the API, which is the point of a tag.
set -euo pipefail
ACC=75a01959bdc5b1c06bf81f3888a8a4a1
NAME=avelrik-counters
API=https://api.cloudflare.com/client/v4
TOK="$(cat /home/sandbox/.vault/cloudflare-deploy-token-kode-ai-deploy-2-expires-jan-8-2027-16bff6/password)"
H="Authorization: Bearer $TOK"
HERE="$(cd "$(dirname "$0")" && pwd)"

EXISTS=$(curl -s -H "$H" "$API/accounts/$ACC/workers/scripts" | jq -r --arg n "$NAME" '[.result[]? | select(.id==$n)] | length > 0')
if [ "$EXISTS" = "true" ]; then
  MIG='null'   # the tag is already applied; sending it again is refused
else
  MIG='{"new_tag":"v1","new_sqlite_classes":["Counters"]}'
fi

jq -n --argjson mig "$MIG" '{
  main_module: "index.mjs",
  compatibility_date: "2026-12-01",
  bindings: [{ type: "durable_object_namespace", name: "COUNTERS", class_name: "Counters" }]
} + (if $mig == null then {} else {migrations: $mig} end)' > "$HERE/metadata.json"

echo "== upload (migrations $MIG)"
curl -s -X PUT -H "$H" \
  -F "metadata=@$HERE/metadata.json;type=application/json" \
  -F "index.mjs=@$HERE/src/index.mjs;type=application/javascript+module" \
  "$API/accounts/$ACC/workers/scripts/$NAME" | jq -c '{success, errors, id:.result.id, modified:.result.modified_on}'

curl -s -X POST -H "$H" -H 'content-type: application/json' -d '{"enabled":true}' \
  "$API/accounts/$ACC/workers/scripts/$NAME/subdomain" > /dev/null
echo "== live: https://avelrik-counters.kodeai.workers.dev"
