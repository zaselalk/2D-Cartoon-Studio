# F19 Automatic checks: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ✅ Implemented. Comes from R3, Check every change automatically.

## Goal

A change that breaks something is noticed within minutes, without anyone having to remember to run the tests.

**Serves:** Free to try and to work on, in the [vision](../../vision.md#what-open-source-means-here).

## Requirements

| ID | Requirement |
| --- | --- |
| F19.1 | Every push to GitHub, on any branch, and every pull request from someone else’s copy runs the type check, the build and all tests on Windows. |
| F19.2 | GitHub shows beside the commit whether it passed, and a failure names the step and the test. |
| F19.3 | The lip-sync tests run too. If Rhubarb cannot be set up, the check fails instead of skipping them. |
| F19.4 | The checks need no key, send nothing to an AI service, and can only read the repository. |
| F19.5 | A newer push to the same branch stops the older check, and a check that hangs is stopped after 15 minutes. |
| F19.6 | `npm test` works from a folder path with a small drive letter. Starting the tests another way from there gives a message that says what to do. |
| F19.7 | The tests also check the documents: links and headings exist, the totals in the requirements are right, IDs match the feature folders, and every test named in a validation exists. |

## Not included

- Opening a browser to test drawing and export ([R4](../../requirements.md#r4-test-drawing-and-export))
- Mac and Linux ([R21](../../requirements.md#r21-open-the-project-to-others))
- Stopping a broken change from being merged. The check only reports
- Releasing or publishing anything ([F20](../20-releases/requirement.md))
