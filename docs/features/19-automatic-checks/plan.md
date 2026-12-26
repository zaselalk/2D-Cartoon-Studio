# F19 Automatic checks: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

Written before building, and corrected afterwards where something turned out differently.

## How it works

1. GitHub Actions starts one job on Windows for every push.
2. The job gets the code, sets up Node 24 and installs the exact versions in `package-lock.json`.
3. It takes Rhubarb from the cache, or runs `npm run setup:lipsync`, which refuses any file but the expected one.
4. It runs `npm run build`, which includes the type check, and then `npm test`. The tests run even if the build failed, so that one push shows every problem.
5. `npm test` starts a small script. It asks Windows how the folder is really written, goes there and starts Vitest with whatever else was typed.
6. The Vite configuration stops with a clear message if Vitest was started from a small drive letter without that script.
7. A new test file reads the documents and compares them with each other and with the tests.

## Decisions

| Decision | Why |
| --- | --- |
| GitHub Actions | The code is already on GitHub, and nothing else has to be set up |
| Windows only | It is the only system the studio is known to work on |
| One job, not one for each step | Everything is installed once, which uses less of the free amount |
| `npm test` corrects the folder before Vitest starts | Tried on 26 December 2026: correcting it in the configuration, or with `--root`, is too late, and the tests still fail |
| The documents are checked as an ordinary test | It needs no other tool, and also runs on the user's computer |
| The lip-sync tests are skipped only outside the automatic checks | Not everyone has set up Rhubarb, but the checks must not leave them out unnoticed |

## Cost

The repository is private, so runs are paid from an amount that GitHub includes in the free plan. When it becomes public, they are free. From [GitHub's pages](https://docs.github.com/en/billing/concepts/product-billing/github-actions), read on 26 December 2026:

| | |
| --- | --- |
| Included each month | $12 |
| Windows, per minute | $0.010, so about 1,200 minutes a month |
| When it is used up, without a payment method | GitHub stops running the checks |
| When it is used up, with a payment method | Further use may be charged, within the budgets set there |

A run takes a little over a minute, as measured in four full runs on 26 December 2026. Even if each counts as two minutes, that is about 600 runs a month.

## Where it is

| File | What it does |
| --- | --- |
| [.github/workflows/checks.yml](../../../.github/workflows/checks.yml) | The job on GitHub |
| [scripts/test.mjs](../../../scripts/test.mjs) | Starts the tests from the right folder, for `npm test` |
| [vite.config.ts](../../../vite.config.ts) | The message about the small drive letter |
| [tests/documents.test.ts](../../../tests/documents.test.ts) | Checks the documents |
| [tests/start.test.ts](../../../tests/start.test.ts) | Checks the start from a small drive letter |

The project format, what is sent to AI services and what the user pays for AI did not change. No new package was needed, and no [rule for specs](../../tech-stack.md#rules-for-every-spec) is broken.

## Known limits

- GitHub's computers are slower than most. A test that takes over a second here may need a longer limit there.
- Whether the GitHub account can be charged after the included amount has to be checked in its settings.
- It cannot see whether a picture or a video is right.
- If GitHub or the Rhubarb download is not reachable, a check can fail although the change is fine.
