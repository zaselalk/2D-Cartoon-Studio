# F01 Cartoon files: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F01.2 | [server](../../../tests/server.test.ts) | refuses to overwrite a newer version, even when saves race<br>saves while the same project is being read |
| F01.3 | [server](../../../tests/server.test.ts) | keeps a backup and leaves no temporary files |
| F01.4 | [edit](../../../tests/edit.test.ts) | goes back and forward through edits, and a new edit drops the redo<br>treats a run of merged edits as one step, but not after a pause |
| F01.5 | [server](../../../tests/server.test.ts) | duplicates, deletes and restores a project with its files |
| F01.6 | [server](../../../tests/server.test.ts) | upgrades an older cartoon when it is opened, and sets the original aside before the first save |
|  | [elements](../../../tests/elements.test.ts) | turns backgrounds into shared places and keeps everything else |
| F01.7 | [server](../../../tests/server.test.ts) | rejects invalid projects, and a damaged one does not hide the rest |
| F01.8 | [server](../../../tests/server.test.ts) | stores and serves assets, and only known types |
| F01.9 | [server](../../../tests/server.test.ts) | only answers the studio page<br>cannot be steered outside the projects folder |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F01.1 | Change a line, wait a second and reload the page. | The change is there, and the top bar said “Saved”. | |
| F01.1 | Stop the server, make a change and start the server again. | It says “Not saved”, and then saves by itself. | |
| F01.2 | Open one cartoon in two windows and change it in both. | The second window says that the cartoon was changed elsewhere. | |
| F01.3 | Work on a cartoon for half an hour, then look in its `backups` folder. | There are at most 10 copies, at least two minutes apart. | |
| F01.8 | Add a file larger than 100 MB. | It is refused, and the message names the limit. | |

## Gaps

No automatic test covers F01.1. It rests on the checks by hand.

These parts are not covered by the tests above:

- F01.2: a crash in the middle of a save
- F01.3: the limit of 10 copies and the two minutes between them
- F01.8: the size limit
