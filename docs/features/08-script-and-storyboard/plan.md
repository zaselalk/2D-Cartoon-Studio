# F08 Script and storyboard: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. `story.step` in the cartoon says how far it has come.
2. Each AI job fills in a simple form. The Director says “left” or “far right”, never coordinates.
3. `applyScript()` and `applyStoryboard()` turn the forms into a valid cartoon and correct common slips, such as people on the same spot or walks without enough time.
4. Ids go from the script to the scenes. That is how finished voices and paintings are found again.
5. A scene is described to AI as a form as well, and whatever AI was not shown is put back afterwards.

## Decisions

| Decision | Why |
| --- | --- |
| AI never writes the document itself | A bad answer cannot break a cartoon |
| The storyboard comes before voices and art | Mistakes are found while they are still cheap |

## Where it is

| File | What it does |
| --- | --- |
| [src/story/Story.tsx](../../../src/story/Story.tsx) | The steps |
| [src/ai/replies.ts](../../../src/ai/replies.ts) | The forms |
| [server/story.ts](../../../server/story.ts) | What each job is asked |
| [src/document/storyboard.ts](../../../src/document/storyboard.ts) | From forms to scenes |
| [src/ai/work.ts](../../../src/ai/work.ts) | Asking, and putting the answer in |

## Main commits

- `8df9025` Add the AI workflow from idea to voiced cartoon (2026-12-23)
- `85f8c7c` Tell stories with facts, things, pictures and a narrator (2026-12-24)
- `e5df4a6` Make cartoons worth watching without sound (2026-12-24)
- `d5b75c9` Seat things on things, and leave room beside people (2026-12-25)

## Known limits

- The Director answers line by line, so nothing happens without words ([R19](../../requirements.md#r19-direct-in-shots-not-only-in-lines)).
- How good a script is cannot be tested automatically.
