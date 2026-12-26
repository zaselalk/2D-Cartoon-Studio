# F05 Elements: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. Each kind has a module in `src/elements/` that says what it can do, how it is posed at a moment, and what AI is told about it.
2. The editor, the timeline and the prompts for AI all read those modules.
3. A scene lists what is placed in it. A place is shared by all scenes set there, and a scene can note what is different for its pieces.
4. Something that has not been made yet is shown as a labelled box, so a scene can be staged first.

## Decisions

| Decision | Why |
| --- | --- |
| One idea of an element instead of separate systems | Selecting, timing, showing and moving work the same for all of them |
| What AI is told comes from the same modules | The prompts never promise what the studio cannot show |

## Where it is

| File | What it does |
| --- | --- |
| [src/elements/index.ts](../../../src/elements/index.ts) | All kinds |
| [src/elements/types.ts](../../../src/elements/types.ts) | What each kind has to provide, and the layers |
| [src/elements/thing.ts](../../../src/elements/thing.ts) | Things |
| [src/elements/place.ts](../../../src/elements/place.ts) | Places and their pieces |
| [src/elements/views.ts](../../../src/elements/views.ts) | How each is drawn |
| [src/editor/ElementSettings.tsx](../../../src/editor/ElementSettings.tsx) | Their settings |

## Main commits

- `3183569` Build cartoons from elements, not only characters (2026-12-24)
- `d2ba1a1` Check before export, show real costs and move background pieces (2026-12-24)
- `419b746` Let characters and backgrounds move in every direction (2026-12-24)

## Known limits

- A thing moves as one stiff picture, so animals cannot act ([R7](../../requirements.md#r7-characters-that-are-not-people)).
