# F12 Drawings: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ✅ Implemented

## Goal

Things can be drawn from simple shapes and changed in words, without losing what was already right.

**Serves:** Everything stays editable, in the [vision](../../vision.md).

## Requirements

| ID | Requirement |
| --- | --- |
| F12.1 | AI can draw a thing from its description. The answer holds only numbers, colours and curves, so it cannot run or load anything. |
| F12.2 | A change asked for in words leaves every other shape exactly as it was. |
| F12.3 | When asked for one thing, a drawing is shown first and used only when the user keeps it. Keeping it is one undo step. |
| F12.4 | Each named colour can be changed by hand. |
| F12.5 | A drawing looks the same in the preview, the video and the page. |
| F12.6 | Up to four things can be drawn in one request, so that they match. |

## Not included

- Drawing by hand in the studio
- Importing or exporting SVG files
