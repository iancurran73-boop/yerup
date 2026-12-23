#!/bin/sh
# Starts a throwaway server with an in-memory database, runs the API checks against it, then stops it.
QUIZ_MIN_SECS=1 PGLITE_DIR=memory PORT=3999 ADMIN_EMAILS=boss@example.com UPLOAD_DIR=/tmp/yerup-test-uploads node --import tsx server/index.ts > /tmp/yerup-test-server.log 2>&1 &
PID=$!
for i in $(seq 1 60); do curl -s localhost:3999/api/health >/dev/null 2>&1 && break; sleep 0.5; done
npx tsx test/api.ts; CODE=$?
kill $PID 2>/dev/null
exit $CODE
