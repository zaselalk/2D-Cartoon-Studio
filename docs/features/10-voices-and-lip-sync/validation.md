# F10 Voices and lip-sync: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F10.1 | [ai](../../../tests/ai.test.ts) | does speech and pictures<br>keeps word times from speech and looks up its cost<br>turns raw samples into a playable file |
| F10.2 | [voices](../../../tests/voices.test.ts) | goes by how someone should sound, and gives nobody the voice of another<br>shares voices only when there are too few, and rather takes one it knows nothing about than the wrong one<br>does not guess what a service leaves out |
| F10.3 | [ai](../../../tests/ai.test.ts) | asks once for each voice and language, and then has it on this computer<br>keeps nothing when it failed, so that it can be tried again |
| F10.4 | [lipsync](../../../tests/lipsync.test.ts) | gives mouth shapes in order for "%s" (%s)<br>takes the demo voice, and gives up quietly on a broken file |
|  | [ai](../../../tests/ai.test.ts) | goes without lip-sync when it is not set up |
|  | [story](../../../tests/story.test.ts) | follows loudness without lip-sync, and leaves out silence at the end |
| F10.5 | [story](../../../tests/story.test.ts) | changes, splits and moves shapes within their neighbours<br>shows them at the right moment |
| F10.6 | [edit](../../../tests/edit.test.ts) | keeps a recording when its line is rewritten, and notices |
| F10.7 | [story](../../../tests/story.test.ts) | follows loudness without lip-sync, and leaves out silence at the end |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F10.2 | Open the voices of a cartoon with two characters. | Each has a different suggestion, with a reason. | |
| F10.4 | Play a line with Rhubarb, then rename its folder and make the line again. | The mouth moves both times, more exactly with Rhubarb. | |

## Gaps

Every requirement has at least one automatic test. The checks by hand cover what the tests cannot see, such as how it looks and sounds.
