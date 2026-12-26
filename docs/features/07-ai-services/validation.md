# F07 AI services: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F07.1 | [ai](../../../tests/ai.test.ts) | asks for text held to a schema and reports the cost<br>asks for text held to a schema, and not to be stored<br>does speech and pictures<br>works without a key and with servers that list nothing |
| F07.2 | [ai](../../../tests/ai.test.ts) | does every job offline, for free, the same each time<br>fits any schema the studio asks for |
| F07.3 | [ai](../../../tests/ai.test.ts) | keeps the key on the server, outside the project folder<br>keeps the key when renaming, but not when the address changes<br>never overwrites a damaged settings file |
| F07.4 | [ai](../../../tests/ai.test.ts) | tests the key without spending |
| F07.5 | [ai](../../../tests/ai.test.ts) | has one bad reply corrected, telling the model what was wrong<br>gives up after the second bad reply<br>describes the schema in words when the model cannot be held to one |
| F07.6 | [ai](../../../tests/ai.test.ts) | does not repeat requests that may have been charged<br>waits out a rate limit, then gives up with a clear message |
| F07.7 | [ai](../../../tests/ai.test.ts) | stops the request to the service when the page cancels |
|  | [stream](../../../tests/stream.test.ts) | stop at once when cancelled |
| F07.8 | [stream](../../../tests/stream.test.ts) | tell how far they are, first thinking and then writing<br>may take as long as they like while they keep coming, but not once they stop<br>warns about a slow model once that is clear |
| F07.9 | [freeLimits](../../../tests/freeLimits.test.ts) | holds a request back once today is used up, and says until when<br>counts the minute itself, which the service does not tell<br>does not go to another model than the one it waited for |
|  | [stream](../../../tests/stream.test.ts) | are held back when none are left, unless they are to be sent anyway |
| F07.10 | [stream](../../../tests/stream.test.ts) | is offered only for models that are known to allow it |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F07.1 | With the owner’s agreement to the cost, use “Try it” once for text, voice and picture at each service. | Each gives a sample. | |
| F07.3 | Save a key and look at what the page receives from `/api/ai`. | It says only that a key is set. | |

## Gaps

Every requirement has at least one automatic test. The checks by hand cover what the tests cannot see, such as how it looks and sounds.
