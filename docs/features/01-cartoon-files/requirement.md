# F01 Cartoon files: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ✅ Implemented

## Goal

A cartoon is always saved, and nobody loses work through a crash, a mistake or a new version of the studio.

**Serves:** It is yours, in the [vision](../../vision.md).

## Requirements

| ID | Requirement |
| --- | --- |
| F01.1 | Every change is saved shortly after it is made, without a save button. A save that failed is tried again. |
| F01.2 | A crash never leaves half a file, and a window with an older version never overwrites a newer one. |
| F01.3 | Up to 10 earlier copies are kept, at least two minutes apart. |
| F01.4 | Up to 200 steps can be undone and redone. A drag or a run of typing is one step. |
| F01.5 | A cartoon can be duplicated with its files. A deleted one goes to a trash and can be brought back. |
| F01.6 | A cartoon in an older format is upgraded when it is opened, and the original file is kept. |
| F01.7 | A damaged cartoon is reported and does not hide the others. |
| F01.8 | The user can add their own pictures and sounds of known types, up to 100 MB each. |
| F01.9 | Only the studio page can use the local server, and nothing can reach outside the folders of the cartoons. |

## Not included

- Restoring a backup or emptying the trash from the page ([R11](../../requirements.md#r11-move-and-restore-cartoons))
- Moving a cartoon to another computer as one file ([R11](../../requirements.md#r11-move-and-restore-cartoons))
- Working on one cartoon together
