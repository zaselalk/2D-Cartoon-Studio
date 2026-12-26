# F02 Timeline editor: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ✅ Implemented

## Goal

Everything in a cartoon can be changed by hand, by dragging it, without knowing how to animate.

**Serves:** Everything stays editable, in the [vision](../../vision.md).

## Requirements

| ID | Requirement |
| --- | --- |
| F02.1 | Clips can be added, moved, trimmed, copied and deleted. New ones take the first free time on their track. |
| F02.2 | A clip can start with or after a line and then moves with it. Two lines can never wait for each other. |
| F02.3 | Scenes can be added, copied, reordered and removed. One always remains. |
| F02.4 | Elements can be dragged and resized in the picture. This changes the start, or where a walk or move ends, whichever is on screen. |
| F02.5 | The timeline shows a row only where there is something, and new clips go to whoever is selected. |
| F02.6 | Dragging lines up with the playhead, scenes and other clips. Alt turns that off. The timeline can be zoomed. |
| F02.7 | Everything common has a keyboard shortcut, and the shortcuts can be looked up. |
| F02.8 | What is selected is marked in the picture and the timeline, with its tools beside it and in a right-click menu. |
| F02.9 | Words on screen can be changed by double-clicking them. |

## Not included

- Curves and free keyframes
- Changing several clips at once
