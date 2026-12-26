# F16 Model choice: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F16.1 | [models](../../../tests/models.test.ts) | start on the demo and change in one cartoon only |
|  | [ai](../../../tests/ai.test.ts) | are optional, so older projects still open |
| F16.2 | [models](../../../tests/models.test.ts) | follows the aim<br>judges drawing by drawing, not by thinking<br>gives stars by how close a model comes to the best of them |
| F16.3 | [models](../../../tests/models.test.ts) | never suggests a model known not to be able to do the job<br>lists every model, the most promising first and those that cannot do it last |
| F16.4 | [models](../../../tests/models.test.ts) | says what is not known instead of counting it as an ability<br>prefers a rated model, and says when one is not rated |
| F16.5 | [models](../../../tests/models.test.ts) | reads the script until there are scenes<br>reads the scenes of a finished cartoon<br>knows which jobs are done, and prices only what is left |
| F16.6 | [models](../../../tests/models.test.ts) | asks for a model instead of quietly using the demo, once there is a choice<br>does not suggest the demo while a real service is there |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F16.7 | Choose the link beside a button that uses AI. | Only models for that job are listed, and one click chooses and closes. | |

## Gaps

No automatic test covers F16.7. It rests on the checks by hand.
