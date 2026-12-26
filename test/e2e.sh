#!/bin/sh
# Builds the site, then clicks through a whole night, the admin and the practice night in real browsers.
# Each script gets its own throwaway server with an in-memory database, so all three run at the same time.
# Usage: sh test/e2e.sh [folder for screenshots]
npx vite build > /dev/null || exit 1
OUT="${1:-/tmp/yu-shots}"; mkdir -p "$OUT"
one() {   # name, port
  URL="http://127.0.0.1:$2"; UP="/tmp/yerup-e2e-uploads-$1"; LOG="/tmp/yerup-$1-server.log"
  rm -rf "$UP"
  if curl -s "$URL/api/health" >/dev/null 2>&1; then echo "Port $2 is already in use. Stop what is running there first."; return 1; fi
  PGLITE_DIR=memory PORT=$2 APP_URL=$URL ADMIN_EMAILS=boss@example.com UPLOAD_DIR=$UP node --import tsx server/index.ts > "$LOG" 2>&1 &
  PID=$!
  for i in $(seq 1 60); do curl -s "$URL/api/health" >/dev/null 2>&1 && break; sleep 0.5; done
  /usr/bin/python3 "test/$1.py" "$URL" "$OUT"; RESULT=$?
  kill $PID 2>/dev/null
  return $RESULT
}
one e2e 3998 > "$OUT/e2e.log" 2>&1 & A=$!
one e2e_admin 3997 > "$OUT/e2e_admin.log" 2>&1 & B=$!
one e2e_gaps 3996 > "$OUT/e2e_gaps.log" 2>&1 & C=$!
CODE=0
wait $A || CODE=1
wait $B || CODE=1
wait $C || CODE=1
cat "$OUT/e2e.log" "$OUT/e2e_admin.log" "$OUT/e2e_gaps.log"
exit $CODE
