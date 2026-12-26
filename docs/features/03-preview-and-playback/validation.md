# F03 Preview and playback: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F03.1 | [evaluate](../../../tests/evaluate.test.ts) | gives the same picture for the same time, in any order |
| F03.2 | [document](../../../tests/document.test.ts) | keeps every scene on whole frames<br>gives each frame to exactly one scene, switching on the cut |
| F03.3 | [evaluate](../../../tests/evaluate.test.ts) | fades between scenes, but never opens on black |
| F03.4 | [watchable](../../../tests/watchable.test.ts) | shows a person from head to feet, much larger than a wide shot<br>fits everyone in %s |
|  | [moving](../../../tests/moving.test.ts) | keeps whoever a %s shot looks at in the picture, however far away |
|  | [evaluate](../../../tests/evaluate.test.ts) | never shows past the edge of the background in %s |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F03.5 | Play a cartoon with voices, and jump to several places while it plays. | Mouths and voices stay together from every starting point. | |
| F03.6 | Change the resolution from 720p to 4K and compare the same moment. | Only the sharpness differs. | |

## Gaps

No automatic test covers F03.5 and F03.6. They rest on the checks by hand.
