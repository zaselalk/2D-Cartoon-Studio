# F18 Library: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F18.1 | [library](../../../tests/library.test.ts) | keeps everything about a character and nothing about the cartoon<br>takes along what a place is built from, with only the pictures it needs |
| F18.2 | [library](../../../tests/library.test.ts) | copies a place with its pieces into another cartoon, and does not mix them up with what is there<br>leaves a cartoon as it is when the item changes, and says that there is a newer version |
| F18.3 | [library](../../../tests/library.test.ts) | keeps pieces, and what scenes say about them, when a place is renewed<br>can go back to what a thing looked like before |
| F18.4 | [library](../../../tests/library.test.ts) | extends an item into a new one that remembers it |
| F18.5 | [library](../../../tests/library.test.ts) | uses what fits, says why, and does not count it as something to make<br>makes something new after all from what the writer wrote, and leaves nothing behind<br>extends something: it waits until it was changed, and starts from what there is<br>keeps what the user decided when the script is written again |
| F18.6 | [library](../../../tests/library.test.ts) | finds what a story talks about, the likeliest first |
|  | [ai](../../../tests/ai.test.ts) | finds what shares no word, and only once it is turned on<br>leaves a small library to words<br>asks about each item once, and again only when it says something else |
| F18.7 | [library](../../../tests/library.test.ts) | tells art styles apart, but not by commas |
| F18.8 | [library](../../../tests/library.test.ts) | is kept apart from the cartoons, with its own files<br>is empty before anything is saved, and refuses a mix of the two |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F18.4 | Save a character, change it on its own page, then open a cartoon that has a copy. | The copy looks as before, and the studio says that there is a newer version. | |
| F18.5 | Write a script with the demo while the library has a fitting character. | The script step shows what comes from the library, and each can be changed. | |

## Gaps

Every requirement has at least one automatic test. The checks by hand cover what the tests cannot see, such as how it looks and sounds.
