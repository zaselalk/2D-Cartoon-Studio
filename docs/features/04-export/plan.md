# F04 Export: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. `exportVideo()` checks what the browser can encode, mixes the whole sound, then draws and encodes frame by frame. The MP4 is built in memory.
2. It works on a snapshot, so later edits do not get into the video.
3. `checkExport()` decodes the video and draws about 60 of the same moments again. Each frame must look more like its own moment than like the one before or after it.
4. `readyFindings()` looks through the cartoon half a second after the last change, using the same pure functions as the preview.

## Decisions

| Decision | Why |
| --- | --- |
| The browser encodes | No video program to install, and the same drawing code as the preview |
| Compare with neighbouring frames, not only with a limit | A frame that is one step out of place looks almost right, and would pass a simple limit |

## Where it is

| File | What it does |
| --- | --- |
| [src/exportVideo.ts](../../../src/exportVideo.ts) | Drawing and encoding |
| [src/checkExport.ts](../../../src/checkExport.ts) | The check afterwards and the sync test |
| [src/document/ready.ts](../../../src/document/ready.ts) | The check before |
| [src/editor/Ready.tsx](../../../src/editor/Ready.tsx) | Its list, with buttons to fix or go there |

## Main commits

- `74cec54` Add cartoon studio with data-driven scenes and MP4 export (2026-12-23)
- `d2ba1a1` Check before export, show real costs and move background pieces (2026-12-24)

## Known limits

- No automatic test runs an export ([R4](../../requirements.md#r4-test-drawing-and-export)). It is the largest gap in validation.
- The browser needs H.264 and AAC encoders.
- Long silences and hidden people are not noticed ([R16](../../requirements.md#r16-no-silences-and-nobody-hidden)).
