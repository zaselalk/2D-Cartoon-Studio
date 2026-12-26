# F17 Costs: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. The server adds one line to `usage.jsonl` in the user folder for each request.
2. Prices are worked out on the server when the answer arrives, from what was used and the list prices of that day.
3. Estimates before a request use the middle of at least three earlier ones for the same job and model.
4. Costs that cartoons noted before there was one record are added in when it is read.

## Decisions

| Decision | Why |
| --- | --- |
| The server keeps the record, not the page | Failed, cancelled and trial requests were missing before |
| The middle, not the average | One unusual answer does not change it |
| Noting never fails a request | An answer that was paid for matters more than the note about it |

## Where it is

| File | What it does |
| --- | --- |
| [server/usage.ts](../../../server/usage.ts) | The record |
| [src/ai/usage.ts](../../../src/ai/usage.ts) | Prices and sums |
| [src/ai/prices.ts](../../../src/ai/prices.ts) | Prices beforehand |
| [src/ai/UsagePage.tsx](../../../src/ai/UsagePage.tsx) | The page |

## Main commits

- `91d5c67` Keep one record of what AI is used for and what it costs (2026-12-24)
- `f73a373` Give AI usage a page of its own (2026-12-24)
- `d2ba1a1` Check before export, show real costs and move background pieces (2026-12-24)

## Known limits

- Nothing stops costs from adding up ([R13](../../requirements.md#r13-a-spending-limit)).
- The number of searches a model makes is not part of the estimate.
