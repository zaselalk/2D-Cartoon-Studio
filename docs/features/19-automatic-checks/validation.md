# F19 Automatic checks: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026, here and on GitHub. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F19.6 | [start](../../../tests/start.test.ts) | works with npm test, which passes on what was typed<br>says what to do when they are started another way |
| F19.7 | [documents](../../../tests/documents.test.ts) | link only to files and headings that exist<br>count the requirements correctly<br>say the same in the requirements and in the folder of each feature<br>name only tests that exist |

The documents test is also shown documents with a fault in them, and has to find it.

## Checks by hand

These were done on two short-lived branches. Do them again when the workflow changes.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F19.1 | Push a branch and open the run on GitHub. | The type check, the build and as many tests as on the user's computer have run. | 26 December 2026 |
| F19.1 | Open a pull request from a copy of the repository that belongs to someone else. | The same checks run, after the maintainer allowed it if it is their first. | |
| F19.2 | On a branch for trying, push a type error, a failing test and a dead link, then remove the branch. | All three are named, and the commit is marked as failed. | 26 December 2026 |
| F19.3 | Open the test step of the run. | No lip-sync test was skipped. The second run takes Rhubarb from the cache. | 26 December 2026 |
| F19.4 | Read the workflow. | It names no secrets, and its permission is to read the contents only. | 26 December 2026 |
| F19.5 | Push twice, one straight after the other. | The first run is cancelled. | 26 December 2026 |

## Gaps

No automatic test covers F19.1, F19.2, F19.3, F19.4 and F19.5. They rest on the checks by hand.

These parts were not tried:

- F19.1: a pull request from someone else, since there was none yet
- F19.3: that the check fails when Rhubarb cannot be set up
- F19.5: the limit of 15 minutes
