# F07 AI services: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. The page asks the local server, which adds the key and calls the service through one interface, `ProviderAdapter`.
2. Each kind of service is one plug-in. The settings form is built from the fields that the plug-in lists.
3. All plug-ins share the code for time limits, waiting, size limits and clear messages.
4. Answers must match a schema. If a service refuses schemas, the form is described in words instead.
5. Sound and pictures are saved into the cartoon as soon as they arrive.

## Decisions

| Decision | Why |
| --- | --- |
| Plug-ins with one interface | No tie to one company, and a new service touches no other code |
| Keys in the user folder | Sharing the folder of a cartoon never shares a key |
| No fixed time limit for written answers | Slow models were cut off after the user had already paid |

## Where it is

| File | What it does |
| --- | --- |
| [server/providers/types.ts](../../../server/providers/types.ts) | What a plug-in has to provide |
| [server/ai.ts](../../../server/ai.ts) | Running and checking requests |
| [server/settings.ts](../../../server/settings.ts) | Services and keys |
| [server/providers/http.ts](../../../server/providers/http.ts) | Limits, waiting and messages |
| [server/freeLimits.ts](../../../server/freeLimits.ts) | Free requests that are left |
| [src/ai/AiSettings.tsx](../../../src/ai/AiSettings.tsx) | The settings screen |

## Main commits

- `e8f2780` Add AI provider plug-ins and settings (2026-12-23)
- `2ffbc8b` Add Google AI Studio as an AI provider (2026-12-23)
- `16c7823` Follow answers as they are written, and never cut off a slow model (2026-12-25)
- `9f5c15e` Look at the free limit before asking a free model (2026-12-25)

## Known limits

- Keys are stored as plain text.
- Only OpenRouter tells how many free requests are left.
