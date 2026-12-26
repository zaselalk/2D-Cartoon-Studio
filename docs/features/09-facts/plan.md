# F09 Facts: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. The Researcher first searches and writes sentences with sources. A second request sorts them, together with the notes, into single facts.
2. Only pages that the service cites count as sources, not links in the text.
3. The Writer gets numbered facts and answers with the numbers each line uses.
4. Text from web pages is marked as material to read, never as instructions.

## Decisions

| Decision | Why |
| --- | --- |
| Facts before the script | It is easier to check a list than a finished story |
| Google’s search is not used | Its terms do not allow the results to be kept and turned into something else |

## Where it is

| File | What it does |
| --- | --- |
| [src/story/Facts.tsx](../../../src/story/Facts.tsx) | The step |
| [src/document/facts.ts](../../../src/document/facts.ts) | Facts, and comparing lines with them |
| [server/providers/search.ts](../../../server/providers/search.ts) | Reading answers with sources |
| [server/story.ts](../../../server/story.ts) | What the Researcher is asked |

## Main commits

- `85f8c7c` Tell stories with facts, things, pictures and a narrator (2026-12-24)
- `d2ba1a1` Check before export, show real costs and move background pieces (2026-12-24)

## Known limits

- Among the real services, only OpenRouter can search the web here.
