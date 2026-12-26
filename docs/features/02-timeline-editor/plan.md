# F02 Timeline editor: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. Edits are pure functions in `document/edit.ts`. The panels only call them, so they can be tested without a page.
2. `layoutProject()` works out real seconds from clips that are tied to lines. Trouble such as a missing line falls back to plain scene time.
3. Each drag has its own merge key, so the whole drag is one undo step.
4. The bar in the picture, the menus and the element list all use the one list of actions in `elementActions.ts`.

## Decisions

| Decision | Why |
| --- | --- |
| Clips are tied to lines, not only to seconds | A new recording or another language has another length, and the scene still fits |
| Each kind of element says what it can do | The rows and tools follow from that, so a new kind needs no change in the timeline |

## Where it is

| File | What it does |
| --- | --- |
| [src/document/edit.ts](../../../src/document/edit.ts) | All edits |
| [src/document/layout.ts](../../../src/document/layout.ts) | From clips to seconds |
| [src/Studio.tsx](../../../src/Studio.tsx) | The editor and its shortcuts |
| [src/editor/Timeline.tsx](../../../src/editor/Timeline.tsx) | Tracks, dragging, snapping and zoom |
| [src/editor/Overlay.tsx](../../../src/editor/Overlay.tsx) | Selecting and dragging in the picture |
| [src/editor/elementActions.ts](../../../src/editor/elementActions.ts) | What can be done with an element |

## Main commits

- `9b367fd` Add scene and timeline editor (2026-12-23)
- `fc94b4a` Redesign the start screen and editor (2026-12-23)
- `d91ec17` Show what is selected, with its tools beside it (2026-12-24)
- `c9c41ac` Make the settings shorter and give them the full height (2026-12-24)
- `1e9886b` Group the timeline tools by who they are for (2026-12-24)

## Known limits

- An unfinished redesign of the editor waits for a decision ([R5](../../requirements.md#r5-decide-on-the-editor-redesign)).
- The screens have no automatic tests ([R4](../../requirements.md#r4-test-drawing-and-export) covers only drawing and export).
