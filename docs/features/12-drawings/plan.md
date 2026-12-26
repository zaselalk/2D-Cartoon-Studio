# F12 Drawings: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. The Drawing artist is a text model that answers with checked JSON: a few named colours and up to 150 shapes.
2. For a change, it sends only what is different, and the studio puts that into the old drawing.
3. A proposal waits in the browser until the user decides, and survives a reload, because it has been paid for.
4. When everything missing is made at once, drawings go straight into the cartoon, and one undo takes them out.

## Decisions

| Decision | Why |
| --- | --- |
| Own format instead of SVG text | It is safe, small and easy to change in part |
| Paths are read by one piece of code | Holes and curves cannot differ between preview and video |

## Where it is

| File | What it does |
| --- | --- |
| [src/document/drawing.ts](../../../src/document/drawing.ts) | The format, its limits and changes |
| [src/document/path.ts](../../../src/document/path.ts) | Reading paths |
| [server/drawings.ts](../../../server/drawings.ts) | What the artist is asked |
| [src/ai/proposals.ts](../../../src/ai/proposals.ts) | Drawings that wait for an answer |
| [src/editor/DrawingSettings.tsx](../../../src/editor/DrawingSettings.tsx) | Creating, changing and recolouring |

## Main commits

- `73caf8b` Create and change drawings for things with AI (2026-12-24)
- `aade079` Give all art one guide, and compare and go back to earlier versions (2026-12-24)

## Known limits

- At most 150 shapes and 16 colours, so detailed things have to be painted.
