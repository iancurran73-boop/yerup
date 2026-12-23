#!/bin/sh
# Builds the site, starts a throwaway server with an in-memory database, and clicks through
# a whole night and then the admin in a real browser.
npx vite build > /dev/null || exit 1
rm -rf /tmp/yerup-test-uploads
PGLITE_DIR=memory PORT=3998 APP_URL=http://127.0.0.1:3998 ADMIN_EMAILS=boss@example.com UPLOAD_DIR=/tmp/yerup-test-uploads node --import tsx server/index.ts > /tmp/yerup-e2e-server.log 2>&1 &
PID=$!
for i in $(seq 1 60); do curl -s localhost:3998/api/health >/dev/null 2>&1 && break; sleep 0.5; done
OUT="${1:-/tmp/yu-shots}"; mkdir -p "$OUT"
/usr/bin/python3 test/e2e.py http://127.0.0.1:3998 "$OUT"; CODE=$?
/usr/bin/python3 test/e2e_admin.py http://127.0.0.1:3998 "$OUT" || CODE=1
/usr/bin/python3 test/e2e_gaps.py http://127.0.0.1:3998 "$OUT" || CODE=1
kill $PID 2>/dev/null
exit $CODE
