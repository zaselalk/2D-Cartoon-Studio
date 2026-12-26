# F12 Drawings: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F12.1 | [ai](../../../tests/ai.test.ts) | takes a drawing only as shapes that cannot act or fetch anything |
|  | [drawing](../../../tests/drawing.test.ts) | refuse anything too big, too detailed or unclear<br>keep nothing besides what the format names |
| F12.2 | [drawing](../../../tests/drawing.test.ts) | leaves every shape that is not mentioned exactly as it was<br>changes a shape in place, or moves it when asked |
| F12.3 | [drawing](../../../tests/drawing.test.ts) | is put forward without changing the cartoon<br>sets the picture aside when a drawing is kept, and undo brings it back |
| F12.5 | [drawing](../../../tests/drawing.test.ts) | measures every command as Pixi does<br>finds holes, also where they touch the edge or lie next to each other |
| F12.6 | [guide](../../../tests/guide.test.ts) | come back named, one for each |
|  | [queue](../../../tests/queue.test.ts) | splits evenly, never leaving one behind<br>asks for waiting drawings at once, and for a bad one again alone |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F12.3 | Create a drawing with the demo, reload the page, then discard it. | It is still offered after the reload, and the cartoon does not change. | |
| F12.4 | Change one colour of a drawing. | Only the parts with that colour change. | |
| F12.5 | Export a cartoon with a drawing that has holes. | The check of the export passes. | |

## Gaps

No automatic test covers F12.4. It rests on the checks by hand.
