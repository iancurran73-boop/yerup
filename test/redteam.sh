#!/bin/sh
# Attack tests. Starts two throwaway servers with in-memory databases, attacks them, then stops them.
#   one as on a developer's laptop (sign-in links are handed back so the tests can sign in),
#   one set up like the live site (an https address, payments switched on with made-up keys).
rm -rf /tmp/yerup-redteam-uploads
PGLITE_DIR=memory PORT=3981 APP_URL=http://127.0.0.1:3981 ADMIN_EMAILS=boss@example.com UPLOAD_DIR=/tmp/yerup-redteam-uploads SSE_PER_IP=8 node --import tsx server/index.ts > /tmp/yerup-redteam-1.log 2>&1 &
P1=$!
PGLITE_DIR=memory PORT=3982 APP_URL=https://yerup.example ADMIN_EMAILS=boss@example.com UPLOAD_DIR=/tmp/yerup-redteam-uploads STRIPE_SECRET_KEY=sk_test_made_up STRIPE_WEBHOOK_SECRET=whsec_made_up node --import tsx server/index.ts > /tmp/yerup-redteam-2.log 2>&1 &
P2=$!
for i in $(seq 1 60); do curl -s localhost:3981/api/health >/dev/null 2>&1 && curl -s localhost:3982/api/health >/dev/null 2>&1 && break; sleep 0.5; done
npx tsx test/redteam.ts; CODE=$?
kill $P1 $P2 2>/dev/null
exit $CODE
