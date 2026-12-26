# F04 Export: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ✅ Implemented

## Goal

The user gets a video that is ready to upload, and can trust that it is right.

**Serves:** What you see is what you export (a principle), in the [vision](../../vision.md).

## Requirements

| ID | Requirement |
| --- | --- |
| F04.1 | A cartoon is exported as an MP4 with H.264 video and AAC sound, at 30 frames a second, in 720p, 1080p or 4K. |
| F04.2 | The video is saved in `exports/`, can be watched at once and downloaded. |
| F04.3 | Every video is decoded again and checked: size, length, sound, and frames compared with the preview. |
| F04.4 | A sync test measures the gap between flashes and beeps. |
| F04.5 | An export shows how far it is and can be cancelled, and editing can go on meanwhile. |
| F04.6 | Before an export, the studio lists what is worth a look: missing voices, empty lines, art not made, things cut off, people who speak out of view, and voices for another language. |
| F04.7 | Nothing on that list stops an export, and what may be on purpose is left alone. |
| F04.8 | A browser that cannot encode the video is told so in plain words before the work begins. |

## Not included

- Other video formats
- Subtitle files ([R9](../../requirements.md#r9-captions-that-follow-each-word))
- All languages at once ([R12](../../requirements.md#r12-export-all-languages-at-once))
- Uploading
