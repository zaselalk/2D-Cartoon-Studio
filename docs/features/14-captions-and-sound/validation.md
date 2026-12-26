# F14 Captions and sound: validation

[Requirement](requirement.md) · [Plan](plan.md) · **Validation** · [All requirements](../../requirements.md)

## Automatic tests

All passed on 26 December 2026. Run them with `npm test`.

| Requirement | Test file | Tests |
| --- | --- | --- |
| F14.1 | [watchable](../../../tests/watchable.test.ts) | are written while someone speaks, and only when wanted |
| F14.2 | [watchable](../../../tests/watchable.test.ts) | splits %s without losing anything<br>takes a breath where the sentence does, and leaves no word alone |
| F14.3 | [watchable](../../../tests/watchable.test.ts) | changes words in the pauses of the voice<br>goes by the letters without a voice |
| F14.4 | [watchable](../../../tests/watchable.test.ts) | write captions in Shorts only, and even out the sound<br>are what older ones are offered to become, once |
| F14.5 | [watchable](../../../tests/watchable.test.ts) | brings a quiet and a loud voice to the same strength, whatever their pauses<br>keeps peaks down without touching what is quiet |
| F14.6 | [watchable](../../../tests/watchable.test.ts) | does not pump between lines that follow each other |

## Checks by hand

There is no record that these were done. Write the date in the last column when you do one.

| Requirement | Do this | This should happen | Last done |
| --- | --- | --- | --- |
| F14.1 | Try each look over a light and a dark background. | The words can be read on both, at the size of a phone. | |
| F14.6 | Add music and listen to a scene with several lines. | Every word can be understood, and the music does not jump. | |
| F14.7 | Add an MP3 as a sound and as music, and change how loud each is. | Both are heard in the preview and in the video. | |

## Gaps

No automatic test covers F14.7. It rests on the checks by hand.
