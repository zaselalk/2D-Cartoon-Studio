# F17 Costs: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ✅ Implemented

## Goal

The user knows what something will cost, and what everything has cost.

**Serves:** Costs are in view, in the [vision](../../vision.md).

## Requirements

| ID | Requirement |
| --- | --- |
| F17.1 | Every request that may have cost something is noted, also when it failed or was cancelled. The demo is not. |
| F17.2 | The record never holds what was asked or answered. |
| F17.3 | The price given by the service comes first. Otherwise it is estimated from list prices and marked as such. |
| F17.4 | A price that is not known is never made up, and is counted apart. |
| F17.5 | One page adds up all requests by cartoon, model and job. |
| F17.6 | Prices shown beforehand use what earlier requests really cost, once there are enough of them. |
| F17.7 | The record outlives damage to it, and the renaming and deleting of cartoons. |

## Not included

- A spending limit ([R13](../../requirements.md#r13-a-spending-limit))
- Replacing the bill of the service, which always counts
