# F13 Paintings and art guide: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F13.1 | [guide](../../../tests/guide.test.ts) | leave room to stand from every view |
|  | [story](../../../tests/story.test.ts) | paints a shared place once |
| F13.2 | [facts](../../../tests/facts.test.ts) | removes the plain colour, also inside, and trims the rest<br>keeps thin lines that took on the colour, but not shadows<br>says when it looks wrong |
|  | [ai](../../../tests/ai.test.ts) | asks for see-through things only from models that can make them |
| F13.3 | [guide](../../../tests/guide.test.ts) | comes with the script and is in every request for a painting<br>is in every request for a drawing or clothes, which names the view<br>can be written for a cartoon that has none, and changes nothing that was made |
| F13.4 | [guide](../../../tests/guide.test.ts) | have their landmark painted in, and name no other place<br>say when a painting came out like another, until it is accepted or painted again<br>sees the same picture in other colours, and not two different ones |
| F13.5 | [guide](../../../tests/guide.test.ts) | tells what should change, and nothing when there is no wish<br>keeps the last few versions, and going back loses none |
| F13.6 | [models](../../../tests/models.test.ts) | suggests shapes for simple things and paint for detailed ones, unless told otherwise |
|  | [guide](../../../tests/guide.test.ts) | goes back from a painting to a drawing |
| F13.7 | [ai](../../../tests/ai.test.ts) | saves pictures into the project as they arrive |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F13.2 | With the owner’s agreement to the cost, paint a thing with thin parts, such as a bicycle. | There is no rim of colour and nothing is missing, or the studio says that it may look wrong. | |
| F13.3 | Change a colour in the guide and paint a place again. | The new painting uses it. | |
| F13.5 | Make a background again with a wish, then go back to the earlier one. | Both versions stay available. | |

## Gaps

Every requirement has at least one automatic test. The checks by hand cover what the tests cannot see, such as how it looks and sounds.
