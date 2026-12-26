# F13 Paintings and art guide: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. The Writer makes the guide together with the script. The user can change it, and older cartoons can get one with one request.
2. Prompts are put together from the guide, the description, the view and what stands beside it.
3. Models that cannot leave a background out are asked for a plain colour, which the page then removes.
4. Each new painting is compared with those of the other places at a tiny size.
5. Up to five earlier versions stay with each thing, picture and place.

## Decisions

| Decision | Why |
| --- | --- |
| The same words for everyone, instead of sending earlier paintings of places | Models copied the other place instead of only its style |
| Cutting out happens in the page | It costs nothing and works with every model |

## Where it is

| File | What it does |
| --- | --- |
| [src/document/guide.ts](../../../src/document/guide.ts) | The guide |
| [src/document/takes.ts](../../../src/document/takes.ts) | Prompts, and what still has to be made |
| [src/elements/cutout.ts](../../../src/elements/cutout.ts) | Cutting out |
| [src/elements/likeness.ts](../../../src/elements/likeness.ts) | Finding near copies |
| [src/story/ArtGuide.tsx](../../../src/story/ArtGuide.tsx) | Editing the guide |
| [src/ai/Earlier.tsx](../../../src/ai/Earlier.tsx) | Earlier versions |

## Main commits

- `8df9025` Add the AI workflow from idea to voiced cartoon (2026-12-23)
- `85f8c7c` Tell stories with facts, things, pictures and a narrator (2026-12-24)
- `aade079` Give all art one guide, and compare and go back to earlier versions (2026-12-24)

## Known limits

- Detailed paintings and simple characters can look like two cartoons ([R20](../../requirements.md#r20-people-and-places-in-one-style)).
- Whether art fits together can only be judged by eye.
