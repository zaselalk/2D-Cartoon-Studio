# F10 Voices and lip-sync: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. The page asks for one line at a time, and the server saves the sound before anything else can go wrong.
2. The page decodes it, finds where the talking ends and sends a small WAV to Rhubarb through the server.
3. The recording keeps the words it was made from. If they differ from the line, it needs a new one.
4. Samples are kept in the user folder, by service, model, voice and language.

## Decisions

| Decision | Why |
| --- | --- |
| Results keep the words they were made from | Nothing has to be marked as out of date, so nothing can be forgotten |
| Trouble with the mouth never loses the voice | The recording is already paid for |

## Where it is

| File | What it does |
| --- | --- |
| [src/ai/speech.ts](../../../src/ai/speech.ts) | From a recording to a take |
| [server/lipsync.ts](../../../server/lipsync.ts) | Running Rhubarb |
| [src/ai/voices.ts](../../../src/ai/voices.ts) | Suggesting voices |
| [src/ai/VoicePicker.tsx](../../../src/ai/VoicePicker.tsx) | Finding and hearing voices |
| [server/samples.ts](../../../server/samples.ts) | Samples that were heard |
| [scripts/get-rhubarb.mjs](../../../scripts/get-rhubarb.mjs) | Downloading Rhubarb |

## Main commits

- `8df9025` Add the AI workflow from idea to voiced cartoon (2026-12-23)
- `c2254f0` Make models and voices easier to choose (2026-12-24)

## Known limits

- Rhubarb recognises words only in English. Other languages go by sounds alone.
- The download is only for Windows ([R14](../../requirements.md#r14-lip-sync-on-mac-and-linux)).
- Word times arrive from some services but are not used yet ([R9](../../requirements.md#r9-captions-that-follow-each-word)).
- The lip-sync tests are skipped where Rhubarb is not set up.
