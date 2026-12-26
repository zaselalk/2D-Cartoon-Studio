# F10 Voices and lip-sync: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ✅ Implemented

## Goal

Every line is spoken by a fitting voice, and the mouth moves with it.

**Serves:** Everything stays editable, in the [vision](../../vision.md).

## Requirements

| ID | Requirement |
| --- | --- |
| F10.1 | AI speaks each line, and the sound is saved as soon as it arrives. |
| F10.2 | Each speaker can have their own voice. Fitting ones are suggested from how they should sound, and nobody gets the voice of another unless there are too few. |
| F10.3 | A voice can be heard before it is chosen, and each sample is paid for only once. |
| F10.4 | The mouth follows the recording through Rhubarb, or its loudness where Rhubarb is not set up. |
| F10.5 | Mouth shapes can be corrected in the timeline. |
| F10.6 | When a line is rewritten, its old recording stays and is marked as out of date. |
| F10.7 | Silence at the end of a recording does not slow the scene down. |

## Not included

- Recording the user’s own voice in the studio
- Copying the voice of a real person
