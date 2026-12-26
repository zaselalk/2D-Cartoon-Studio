# F18 Library: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. An item is a small project of its own, in `library/`. So all that can be done with a cartoon also works for it.
2. A copy remembers its item and a short mark of what that looked like. If the marks differ, there is a newer version.
3. The Writer is offered at most 40 finished items, chosen by the words of the story.
4. For searching by meaning, what the service made of each item is kept in one file, so each is sent only once.

## Decisions

| Decision | Why |
| --- | --- |
| Copies instead of links | A finished cartoon never changes on its own |
| Searching by meaning is off at first | It sends descriptions to a service and may cost something |

## Where it is

| File | What it does |
| --- | --- |
| [src/library/items.ts](../../../src/library/items.ts) | What an item is, and searching by words |
| [src/library/bring.ts](../../../src/library/bring.ts) | Into the library and out of it |
| [src/library/script.ts](../../../src/library/script.ts) | Items in a script |
| [src/library/store.ts](../../../src/library/store.ts) | The library in the page |
| [server/vectors.ts](../../../server/vectors.ts) | Searching by meaning |

## Main commits

- `2fa5573` Keep characters, things, places, pictures and art guides in a library (2026-12-24)
- `831266a` Let the writer use what is in the library (2026-12-25)
- `4399c6b` Search a large library by what things mean (2026-12-25)

## Known limits

- Git ignores the library, so it has to be backed up by hand ([R1](../../requirements.md#r1-keep-the-code-safe), [R11](../../requirements.md#r11-move-and-restore-cartoons)).
