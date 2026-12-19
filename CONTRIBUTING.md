# Contributing to VendorVerify

Thanks for helping make online trade in Ghana safer.

## Ground rules

- **Dependency-free and local-first.** No frameworks, no build step, no
  external requests, no analytics. The app must keep working offline from a
  plain static folder.
- **Logic stays pure.** Scoring, validation, search and import/export live
  in `js/logic.js` with no DOM or storage access, so they stay testable.
- **Honest scoring.** Any change to weights or verdict bands needs a clear
  reason in the pull request and updated tests. The score must always come
  with plain-language reasons, never a bare number.
- **No real people in fixtures.** Sample and test data must be fictional.

## Making a change

1. Fork and clone the repo.
2. Run the app with `python3 -m http.server 4173` and open
   `http://127.0.0.1:4173`.
3. Make your change. Add or update tests in `tests/logic.test.js` for any
   logic change.
4. Run `npm test` and make sure everything passes.
5. If the interface changed, regenerate screenshots with
   `CHROME=/path/to/chromium ./scripts/screenshots.sh` and check them at
   desktop and phone widths before committing.
6. Open a pull request describing what changed and why.

## Reporting a problem

Open an issue with what you did, what you expected, and what happened.
Screenshots help. Please do not paste real vendor records or phone numbers
into issues.
