# F15 Work queue: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. The queue belongs to the open cartoon, not to a screen, so it goes on while the user looks at something else.
2. There are three lanes: up to three voices, two drawings and three paintings at a time, and five requests in all. Browsers allow six connections, and saving needs one.
3. After too many requests, a service is left alone for a while. Then one request goes ahead to see whether there is room.
4. What is waiting is kept in the browser’s storage. Finished work is already in the cartoon.

## Decisions

| Decision | Why |
| --- | --- |
| Pausing lets running requests finish | They are being paid for |
| Waiting work never moves to another model by itself | A free request must not become one that costs something |

## Where it is

| File | What it does |
| --- | --- |
| [src/ai/queue.ts](../../../src/ai/queue.ts) | The queue |
| [src/ai/work.ts](../../../src/ai/work.ts) | Making each kind of item |
| [src/ai/Making.tsx](../../../src/ai/Making.tsx) | Buttons, states and prices |
| [src/ai/tasks.ts](../../../src/ai/tasks.ts) | Other AI work, such as scripts |

## Main commits

- `38c5af6` Queue voices and art, and make only what is missing (2026-12-24)
- `aade079` Give all art one guide, and compare and go back to earlier versions (2026-12-24)
- `9f5c15e` Look at the free limit before asking a free model (2026-12-25)

## Known limits

- Closing the page stops requests that are running, and these may still be charged.
