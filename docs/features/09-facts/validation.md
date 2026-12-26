# F09 Facts: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F09.1 | [facts](../../../tests/facts.test.ts) | are only suggested for ideas about something real |
| F09.2 | [ai](../../../tests/ai.test.ts) | searches the web and counts only cited pages as sources |
| F09.3 | [ai](../../../tests/ai.test.ts) | does not search with services whose rules or abilities do not allow it |
| F09.4 | [facts](../../../tests/facts.test.ts) | keep their source, and say when there is none |
| F09.5 | [facts](../../../tests/facts.test.ts) | reach the writer only when ticked, and lines remember theirs |
| F09.6 | [facts](../../../tests/facts.test.ts) | are compared with a line number by number<br>are missed where a number is claimed without any |
| F09.7 | [facts](../../../tests/facts.test.ts) | added by the user survive another search |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F09.4 | Paste notes, find facts with the demo, and look at each source. | Notes, web and missing sources can be told apart. | |
| F09.5 | Untick a fact, write the script and look at the lines. | No line uses that fact. | |

## Gaps

Every requirement has at least one automatic test. The checks by hand cover what the tests cannot see, such as how it looks and sounds.
