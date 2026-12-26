# F11 Languages: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. A line has one version for each language, with its own recording.
2. A translation keeps the words it was made from, so that a later change is noticed.
3. Because other clips are tied to lines, a longer translation moves them along.
4. Captions know scripts without spaces and scripts with broad letters.

## Decisions

| Decision | Why |
| --- | --- |
| Versions inside the line, not a cartoon for each language | Staging, art and later changes are shared |

## Where it is

| File | What it does |
| --- | --- |
| [src/document/takes.ts](../../../src/document/takes.ts) | What needs translating or a voice |
| [src/story/VoicesAndArt.tsx](../../../src/story/VoicesAndArt.tsx) | Adding and translating |
| [src/ai/languages.ts](../../../src/ai/languages.ts) | The languages on offer |
| [src/document/layout.ts](../../../src/document/layout.ts) | Timing for the active language |

## Main commits

- `8df9025` Add the AI workflow from idea to voiced cartoon (2026-12-23)
- `3183569` Build cartoons from elements, not only characters (2026-12-24)

## Known limits

- Nobody can say automatically how good a translation is. The studio asks the user to check a few lines.
