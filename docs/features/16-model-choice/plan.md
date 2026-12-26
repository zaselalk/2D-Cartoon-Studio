# F16 Model choice: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. `needsOf()` counts lines, speakers, languages, places and things.
2. `fitOf()` says what a model cannot do, what to beware of and which wishes it meets.
3. `suggest()` picks by published test results and price, according to the aim.
4. Test results come with the model list of OpenRouter. Those for Google’s own service are written down by hand.

## Decisions

| Decision | Why |
| --- | --- |
| Fixed rules instead of asking AI | They are free, give the same answer every time and can be explained |
| Models belong to the cartoon | Changing one for a new cartoon does not change an old one |

## Where it is

| File | What it does |
| --- | --- |
| [src/ai/needs.ts](../../../src/ai/needs.ts) | What a cartoon needs |
| [src/ai/suggest.ts](../../../src/ai/suggest.ts) | Fit, price and suggestion |
| [src/ai/Models.tsx](../../../src/ai/Models.tsx) | The list of jobs |
| [src/ai/ChooseModel.tsx](../../../src/ai/ChooseModel.tsx) | Changing one job |
| [server/providers/knownModels.ts](../../../server/providers/knownModels.ts) | What is known about Google’s models |

## Main commits

- `55159c6` Choose models per cartoon, with suggestions (2026-12-24)
- `43cbf2c` Choose a model for one job in one click (2026-12-24)
- `c2254f0` Make models and voices easier to choose (2026-12-24)

## Known limits

- Many models have no published results.
- Google’s models and prices have to be checked by hand every month.
