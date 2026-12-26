# F03 Preview and playback: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. `evaluate(project, t)` works out where everything is. It is pure: no clock, no true randomness and no earlier frames.
2. `Stage` draws that with PixiJS. The preview, thumbnails, storyboard and export all use it.
3. All voices, sounds and music are mixed into one buffer as long as the cartoon. The picture follows the clock of that sound.
4. Scenes are laid out in a frame whose short side is always 1080, and scaled to the output at the end.

## Decisions

| Decision | Why |
| --- | --- |
| Finding out where things are is kept apart from drawing them | It can be tested without a browser, and preview and export cannot differ |
| The playhead lives outside React | Playing redraws only what follows the time, not the whole editor |

## Where it is

| File | What it does |
| --- | --- |
| [src/evaluate.ts](../../../src/evaluate.ts) | Everything in the picture at a moment |
| [src/stage.ts](../../../src/stage.ts) | Drawing it |
| [src/player.ts](../../../src/player.ts) | The playhead |
| [src/soundtrack.ts](../../../src/soundtrack.ts) | Mixing the sound |
| [src/project.ts](../../../src/project.ts) | Shapes and resolutions |

## Main commits

- `74cec54` Add cartoon studio with data-driven scenes and MP4 export (2026-12-23)
- `c717fc2` Never open on black, and fit the editor in narrow windows (2026-12-23)
- `e5df4a6` Make cartoons worth watching without sound (2026-12-24)

## Known limits

- Drawing itself has no automatic test ([R4](../../requirements.md#r4-test-drawing-and-export)).
- Light is part of the painting and cannot change ([R18](../../requirements.md#r18-light-weather-and-things-that-switch-on)).
