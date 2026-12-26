# F02 Timeline editor: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F02.1 | [edit](../../../tests/edit.test.ts) | moves a clip to the asked time and keeps its tie to a line<br>trims either end without moving the other<br>finds free time on the same track only<br>puts a copy straight after the original |
| F02.2 | [edit](../../../tests/edit.test.ts) | carries tied clips along when their line moves<br>ties and unties without moving anything<br>refuses to make two lines wait for each other<br>leaves tied clips in place when their line is deleted |
| F02.3 | [edit](../../../tests/edit.test.ts) | adds, copies, reorders and removes scenes, always keeping one |
| F02.4 | [edit](../../../tests/edit.test.ts) | moves the start before a walk and the destination after it<br>resizes the start before a move and the destination after it |
|  | [moving](../../../tests/moving.test.ts) | changes where they start, or where a walk takes them |
| F02.5 | [timeline](../../../tests/timeline.test.ts) | leaves out the empty rows of an element until they are used<br>names the first row that is left, and never drops a clip<br>is what is chosen, or else a character in the scene |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F02.4 | Drag a character before and after a walk. | First the start changes, then the destination. | |
| F02.6 | Drag a clip near the playhead, then again with Alt held. Zoom with Ctrl and the wheel. | It snaps only without Alt, and the time under the pointer stays in place. | |
| F02.7 | Press ? and try each shortcut in the list. | Each does what the list says, and none works while typing in a box. | |
| F02.8 | Select a character, then right-click it. | It is marked in both places, and the menu offers the same actions as the bar. | |
| F02.9 | Double-click a title in the picture, type and press Escape. | The new words are shown, and one undo brings the old ones back. | |

## Gaps

No automatic test covers F02.6, F02.7, F02.8 and F02.9. They rest on the checks by hand.
