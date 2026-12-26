---
name: verify
description: Check a Yer Up change by using the running app like a host and a singer, then trying to break it. Use before any change to server/, client/ or test/ ships. Skip it for changes to docs only.
user-invocable: true
---
1. Run these together, they use different ports: `npx tsc --noEmit`, `npm test`, `sh test/redteam.sh` and `sh test/e2e.sh /tmp/yu-shots`. The browser tests need Python with Playwright and Pillow.
2. Do the whole job your change is for, by hand, in a browser. Start a throwaway copy:
   `npx vite build && PGLITE_DIR=memory PORT=3990 APP_URL=http://127.0.0.1:3990 ADMIN_EMAILS=boss@example.com UPLOAD_DIR=/tmp/yu-verify node --import tsx server/index.ts`
   Sign up at `/signup`, press "sign in" on the page that follows, open a night, then ask for a song on a 375px wide phone page at `/<name>`.
3. Break it: an empty form, 5,000 letters, a double click, the back button, the signal lost halfway, two singers on the last place, the night ended while a phone is still open.
4. Read the browser console and the server's output. A new error is a fail.
5. If you touched sign-in, billing, admin or anything a singer can send, add a line to `test/redteam.ts` that says what must be true.
6. On a fail: fix it, then start again from step 1. A test that fails once and passes the next time is a fail. Find out why.
7. Stop the copy you started, by its own process id.
8. Report the commands you ran, their last lines, and the screenshots. Say what you did not check.

In a Claude cloud session, add Playwright for Python first, at the version of the browser already there:
`pip install --break-system-packages "playwright==$(NODE_PATH=$(npm root -g) node -p "require('playwright/package.json').version")"`

Not covered here: real Stripe payments, real emails and alerts on a locked phone.
