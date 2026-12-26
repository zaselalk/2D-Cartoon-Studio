# F11 Languages: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F11.1 | [ai](../../../tests/ai.test.ts) | goes from an idea to a storyboard and a translation with the demo |
|  | [elements](../../../tests/elements.test.ts) | shows words in each language, falls back to the original, and translates them |
| F11.2 | [elements](../../../tests/elements.test.ts) | shows words in each language, falls back to the original, and translates them |
| F11.3 | [story](../../../tests/story.test.ts) | finds lines to translate, and again when the original changes |
| F11.4 | [document](../../../tests/document.test.ts) | shifts attached clips when the language changes |
|  | [queue](../../../tests/queue.test.ts) | keeps languages apart |
|  | [evaluate](../../../tests/evaluate.test.ts) | follows the lip-sync cues of the active language |
| F11.6 | [voices](../../../tests/voices.test.ts) | keeps to voices for the language, unless there are none |
|  | [ready](../../../tests/ready.test.ts) | knows a voice made for another language |
|  | [models](../../../tests/models.test.ts) | says what is not known instead of counting it as an ability |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F11.5 | Add a language with the demo, make its voices, then switch between the two and export both. | Words, voices and video follow the list. | |

## Gaps

No automatic test covers F11.5. It rests on the checks by hand.
