# F06 Characters: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F06.1 | [evaluate](../../../tests/evaluate.test.ts) | keeps every value finite during %s<br>walks without jumps, even when one walk interrupts another |
| F06.3 | [moving](../../../tests/moving.test.ts) | puts the feet down on the way over %d and %d up, and keeps them there |
| F06.4 | [front](../../../tests/front.test.ts) | is only there for those who look at us<br>gives way to walking, and comes back after it<br>look at us in a new cartoon |
| F06.5 | [moving](../../../tests/moving.test.ts) | makes people smaller and higher the farther away they are, and covers them with whoever is nearer<br>walks there, and comes towards us from the front<br>uses the height as the ground |
| F06.7 | [parts](../../../tests/parts.test.ts) | go behind the head, hide hair and dress the arms<br>take the colours of whoever wears them<br>are refused when they could not be worn<br>change only where asked |
|  | [ai](../../../tests/ai.test.ts) | draws hair, hats and tops, and changes them |
| F06.8 | [front](../../../tests/front.test.ts) | waits until everything they wear is drawn from the front<br>is added without touching the side |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F06.2 | Give a character each of the six expressions. | Each can be told apart at the size of a phone. | |
| F06.6 | Change every setting of a character’s look. | The picture follows at once, from the side and from the front. | |
| F06.7 | Have the demo draw a hat, then discard it, then do it again and keep it. | The character changes only after “Keep”. | |

## Gaps

No automatic test covers F06.2 and F06.6. They rest on the checks by hand.
