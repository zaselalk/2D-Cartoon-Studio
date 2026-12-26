# F14 Captions and sound: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. `captions.ts` splits a line into short groups and finds the pauses in the mouth movement of the recording.
2. The captions are drawn by the studio like everything else, so preview and video match.
3. `soundtrack.ts` mixes everything into one buffer. The sums for loudness are in `loudness.ts`, apart from the browser.

## Decisions

| Decision | Why |
| --- | --- |
| Pauses are read from the mouth shapes | It works with every voice service, also those that send no word times |
| Older cartoons are asked, not changed | Their picture and sound stay as the user left them |

## Where it is

| File | What it does |
| --- | --- |
| [src/document/captions.ts](../../../src/document/captions.ts) | Splitting and timing |
| [src/soundtrack.ts](../../../src/soundtrack.ts) | Mixing |
| [src/loudness.ts](../../../src/loudness.ts) | Loudness and peaks |
| [src/elements/views.ts](../../../src/elements/views.ts) | How captions look |

## Main commits

- `74cec54` Add cartoon studio with data-driven scenes and MP4 export (2026-12-23)
- `e5df4a6` Make cartoons worth watching without sound (2026-12-24)

## Known limits

- Caption times are close, but not exact to the word ([R9](../../requirements.md#r9-captions-that-follow-each-word)).
- Many cartoons have voices only ([R8](../../requirements.md#r8-music-and-sound-effects)).
