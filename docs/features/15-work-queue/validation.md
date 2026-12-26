# F15 Work queue: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F15.1 | [queue](../../../tests/queue.test.ts) | asks once, however often it is pressed |
|  | [facts](../../../tests/facts.test.ts) | counts each once, and matches it to the place it is seen in |
| F15.2 | [queue](../../../tests/queue.test.ts) | makes a few of each kind side by side, and leaves room for saving |
| F15.3 | [queue](../../../tests/queue.test.ts) | paints a place before the things seen in it<br>does not wait for a place that failed |
| F15.4 | [queue](../../../tests/queue.test.ts) | goes on after a failure, and tries it again when asked |
| F15.5 | [queue](../../../tests/queue.test.ts) | waits when there were too many requests, tries one, and then goes on<br>waits as long as the service says, and leaves a long wait to the user |
| F15.6 | [queue](../../../tests/queue.test.ts) | stops only the service that refuses everything |
| F15.7 | [queue](../../../tests/queue.test.ts) | can be paused, cleared and cancelled one by one |
| F15.8 | [queue](../../../tests/queue.test.ts) | sends nothing after closing, and offers what was left the next time |
| F15.9 | [queue](../../../tests/queue.test.ts) | undoes what one press asked for together, and reads the words when a line is begun |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F15.8 | With the demo, ask for everything, close the page at once and open the cartoon again. | The rest is offered, and nothing starts by itself. | |
| F15.10 | Open Voices and art in a cartoon where things are missing. | The number of requests, the services and a price or a warning are shown before anything is sent. | |

## Gaps

No automatic test covers F15.10. It rests on the checks by hand.
