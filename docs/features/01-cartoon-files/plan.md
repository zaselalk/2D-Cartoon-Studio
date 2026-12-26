# F01 Cartoon files: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

How this was built. It was written afterwards, from the code and its history.

## How it works

1. A cartoon is one JSON document in `projects/<id>/project.json`, with its pictures and sounds beside it.
2. Every edit goes through `OpenProject.update()`, which takes a pure function from one project to the next and remembers the old one for undo.
3. 0.6 seconds after the last edit, the page sends the whole document with its revision number. The server checks both, makes a backup if the last one is old enough, writes a temporary file and renames it.
4. If the revision is not the latest, the server refuses and the page asks the user to reload. Other failures are tried again every 5 seconds.
5. Older formats are upgraded on plain data before the schema check.

## Decisions

| Decision | Why |
| --- | --- |
| One document instead of a database | Undo, AI edits, saving and export all work on the same thing, and a cartoon is easy to copy |
| Whole projects are kept for undo | Unchanged parts are shared between them, so it is cheap, and it cannot miss a kind of edit |
| Deleting only moves the folder | A mistake can be put right |

## Where it is

| File | What it does |
| --- | --- |
| [src/document/schema.ts](../../../src/document/schema.ts) | What a cartoon is |
| [src/document/migrate.ts](../../../src/document/migrate.ts) | Upgrades |
| [src/projectStore.ts](../../../src/projectStore.ts) | Edits, undo and saving |
| [server/projects.ts](../../../server/projects.ts) | Files, backups and trash |
| [server/index.ts](../../../server/index.ts) | The API and who may use it |

## Main commits

- `74cec54` Add cartoon studio with data-driven scenes and MP4 export (2026-12-23)
- `3183569` Build cartoons from elements, not only characters (2026-12-24)
- `38c5af6` Queue voices and art, and make only what is missing (2026-12-24)

## Known limits

- After a conflict the user has to reload, and loses what was not saved yet.
- The trash is never emptied, and backups have to be restored by hand.
