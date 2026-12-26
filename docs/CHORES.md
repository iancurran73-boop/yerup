# Weekly chores
Two drafts, both switched off. To turn one on, paste it into Claude Code after `/schedule`, with this repository selected. Turn on one, watch it for two weeks, then add the next.

## Flaky tests (Thursday)
> In iancurran73-boop/yerup, run `npm test`, `sh test/redteam.sh` and `sh test/e2e.sh` three times each, at different minutes of the hour. If any run fails, find the cause and fix the cause. Never add a retry or a longer wait to hide it, and never loosen a check in `test/redteam.ts`. Show the failure before your fix and the pass after it. Open one small pull request, or say "nothing to do". Do not merge it.

## Docs that no longer match the code (Sunday)
> In iancurran73-boop/yerup, compare README.md, BUILD_NOTES.md, CLAUDE.md, `docs/` and `deploy/DEPLOY.md` with the code. Check every command, file name, number and price. Start with the prices: search for every £ figure and check they agree. Where a document is wrong, fix the document. Where the code looks wrong, do not change it: say so in the pull request. Open one small pull request, or say "nothing to do". Do not merge it.
