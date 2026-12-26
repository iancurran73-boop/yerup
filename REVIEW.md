# Always flag
- one account able to see or change another account's data
- a new route with no `guard`, or a billing or people route with no `ownerOnly`
- text from outside that skips `clean`, or SQL built by joining strings
- a singer's name kept, logged or emailed after the night ends
- a price changed in one place and not everywhere else it appears
- a query inside a loop
- an error that is caught and then ignored, with no reason given
- a test changed only to make it pass

# Never flag
- line length and dense one-line code: that is the style here
- old code this change does not touch
- naming taste, or "consider maybe" comments

# How to write a finding
1. what breaks, for whom
2. the exact input that breaks it
3. the class of bug, not just this one line

No input that breaks it? Then it is not a finding.
