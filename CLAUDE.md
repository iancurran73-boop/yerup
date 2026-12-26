# Yer Up
Karaoke requests, quizzes, bingo and draws for pubs and presenters, run from one QR code.

## Run it
- start: `npm run dev`, then http://localhost:5173 (no `.env` needed; it keeps a small database in `./data`)
- test: `npm test` (rotation rules, then API checks on a throwaway server)
- check types: `npx tsc --noEmit`
- attack tests: `sh test/redteam.sh`
- browser tests: `sh test/e2e.sh [folder for screenshots]`

## Find it
- `server/` Express and plain SQL, `client/src/` React pages, `deploy/` the server runbook. README.md has the full map.
- read docs/SECURITY.md before you touch sign-in, billing, admin or singers' details
- read docs/DESIGN.md before any new screen, and docs/PRODUCT.md before a new feature

## Hard rules
- run /verify before you say you are done
- small commits, one idea each, never on main
- a new dependency needs one line: why
- the server decides. Check who is asking with `guard`, and `ownerOnly` for billing, and pass text from outside through `clean`
- a price lives in many places that must match. Start with "Prices, in one place" in README.md, then search the whole repository for the old figure: Pro prices are also in `server/pages.ts`
- a new public page goes in `FIXED` in `server/pages.ts`, in `client/public/sitemap.xml`, and its address in `RESERVED` in `server/core.ts`
- singers' names are deleted when the night ends. Nothing new may keep them
- do not edit `dist/`, it is built
