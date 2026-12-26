# How we work from specs

Every finished feature has a folder here. It says what the feature does, how it was built and how it is checked. The [requirements](../requirements.md#implemented) list them all.

## From idea to finished work

1. **Suggest.** Say what someone could do afterwards, and which promise in the [vision](../vision.md#what-we-promise) it serves. An accepted idea gets a number and a place in the [requirements](../requirements.md#to-be-implemented).
2. **Pick** the first item that is not waiting for another.
3. **Write the spec** in a new folder here, with the next free number, such as `19-sit-and-hold`. It is agreed on before any code is written.
4. **Build** in small commits, with tests that show each requirement is met.
5. **Finish** by filling in the validation, moving the requirements to [Implemented](../requirements.md#implemented), and updating the architecture, the user guide and the [roadmap](../roadmap.md).

A spec is three short documents:

| Document | What it answers |
| --- | --- |
| `requirement.md` | What can the user do afterwards, and which promise in the vision does it serve? What happens when something fails? What is not included? |
| `plan.md` | Which parts change? Does the project format change? Which [rules](../tech-stack.md#rules-for-every-spec) are affected? What must be decided first? |
| `validation.md` | How is each requirement checked, by a test or by hand? What is not covered? |

[Work queue](15-work-queue/requirement.md) is a good example to follow.

Small fixes need no spec. Anything that changes the project format, what is sent to AI services, or what the user pays for always does.
