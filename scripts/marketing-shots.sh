#!/bin/sh
# Rebuilds the real screens shown on the marketing page, from a throwaway copy with an in-memory database.
npx vite build > /dev/null || exit 1
PGLITE_DIR=memory PORT=3997 APP_URL=http://127.0.0.1:3997 UPLOAD_DIR=/tmp/yerup-shots-uploads node --import tsx server/index.ts > /tmp/yerup-shots-server.log 2>&1 &
PID=$!
for i in $(seq 1 60); do curl -s localhost:3997/api/health >/dev/null 2>&1 && break; sleep 0.5; done
mkdir -p client/public/shots
/usr/bin/python3 scripts/marketing-shots.py http://127.0.0.1:3997 client/public/shots; CODE=$?
kill $PID 2>/dev/null
exit $CODE
