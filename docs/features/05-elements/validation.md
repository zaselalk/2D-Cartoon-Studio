# F05 Elements: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F05.1 | [timeline](../../../tests/timeline.test.ts) | keeps one named row for an element with nothing in it |
|  | [facts](../../../tests/facts.test.ts) | shows things, pictures and words, and never the narrator |
| F05.2 | [elements](../../../tests/elements.test.ts) | stay in view for the whole scene unless told when |
|  | [facts](../../../tests/facts.test.ts) | lets something stay until a line, however long the lines before it take |
| F05.3 | [elements](../../../tests/elements.test.ts) | move and grow, one move taking over from the last<br>can be looked at by the camera without leaving the background |
| F05.4 | [elements](../../../tests/elements.test.ts) | zooms a picture for as long as it is shown |
| F05.5 | [elements](../../../tests/elements.test.ts) | shows words in each language, falls back to the original, and translates them |
| F05.6 | [elements](../../../tests/elements.test.ts) | draws far pieces first and changes them in every scene<br>can differ in one scene only<br>can be moved in every scene or only in one |
|  | [moving](../../../tests/moving.test.ts) | glides in the scene that has the clip, and only there |
| F05.7 | [edit](../../../tests/edit.test.ts) | takes an element out of one scene, and brings it back with undo<br>knows which scenes an element is in, also as part of a background |
|  | [elements](../../../tests/elements.test.ts) | forgets pieces that are gone, and keeps a place that is in use |
| F05.8 | [edit](../../../tests/edit.test.ts) | puts a new thing where it covers least<br>finds newcomers their own place to stand |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F05.1 | Add one of each kind and select them in turn. | Each has only the tools and rows that fit it. | |
| F05.6 | Drag a piece of a background, first for every scene and then for one. | The other scenes change only the first time. | |

## Gaps

Every requirement has at least one automatic test. The checks by hand cover what the tests cannot see, such as how it looks and sounds.
