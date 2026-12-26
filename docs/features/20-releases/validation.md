# F20 Releases: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`. They use made-up versions in temporary folders and need no network.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F20.3 | [releases](../../../tests/releases.test.ts) | refuses a tag that is not a version<br>refuses a tag or a lock file with another version<br>refuses a commit that is not on main<br>refuses notes that are missing or not committed<br>refuses notes with a heading that is missing or empty |
| F20.4 | [releases](../../../tests/releases.test.ts) | lets a complete version through, with and without the name of the tag |
| F20.5 | [releases](../../../tests/releases.test.ts) | has complete notes for the version of the studio |

The test of F20.5 sees only that each heading has something under it. Whether the notes are true is checked by hand.

## Checks by hand

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F20.1 | Push the tag of a new version. Look at the releases, also in a browser that is not signed in. | There is a draft with the notes. Without signing in, it cannot be seen. | |
| F20.2 | Try the release with a failing test, in a copy of the repository. | The run stops at the checks, and there is no draft. | |
| F20.3 | Push the tag `v9.9.9`, then remove it. | The first job fails and names the reason. The checks do not start, and there is no draft. | |
| F20.5 | Follow the notes in an empty folder, up to an exported sample. Then follow How to update, from a download with one cartoon in it. | The studio starts, and the cartoon opens and looks the same. | 26 December 2026, on Windows |
| F20.6 | Start the last job again while the draft is there. | It stops and says that this version exists. The draft has not changed. | |
| F20.7 | Read both workflows. | Only the last job may write, and no secret is named. | 26 December 2026 |

For F20.5, both downloads were made from the code on this computer, in the way GitHub makes them. The lip-sync setup was not repeated.

## Gaps

- F20.1, F20.2 and F20.6 were not tried yet, and neither was F20.3 on GitHub.
- F20.2 needs a copy of the repository on GitHub. Without one, it rests on reading the workflow: the last job needs the checks to pass.
- F20.5 was checked only on Windows.
