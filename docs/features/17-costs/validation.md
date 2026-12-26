# F17 Costs: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F17.1 | [usage](../../../tests/usage.test.ts) | notes each cartoon, both tries of a corrected answer, and nothing that was said<br>counts answers that were paid for but could not be used<br>counts a cancelled request as one whose price is not known<br>leaves out the demo and requests that were turned down |
| F17.2 | [usage](../../../tests/usage.test.ts) | notes each cartoon, both tries of a corrected answer, and nothing that was said |
| F17.3 | [usage](../../../tests/usage.test.ts) | takes the word of the service over any list<br>estimates from list prices otherwise |
| F17.4 | [usage](../../../tests/usage.test.ts) | never makes up a price<br>keeps estimates and unknown prices apart |
| F17.5 | [usage](../../../tests/usage.test.ts) | groups the costliest first, under the latest name<br>goes by the calendar of the user |
| F17.6 | [usage](../../../tests/usage.test.ts) | is the middle of at least three that worked |
|  | [models](../../../tests/models.test.ts) | estimates only what has a price |
| F17.7 | [usage](../../../tests/usage.test.ts) | outlives damage, renaming and deleting, and counts what cartoons noted before |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F17.5 | Open AI usage, then use the back button. | The sums match the list of requests, and the cartoon is still open. | |
| F17.6 | Compare the price shown before a request with the one noted afterwards. | They are close, or the first says “about”. | |

## Gaps

Every requirement has at least one automatic test. The checks by hand cover what the tests cannot see, such as how it looks and sounds.
