# Tech stack

What the studio is built with, why, and what a spec may not change without saying so. For how the parts work together, see [Architecture](architecture.md). For how each feature is built, see its plan, listed in the [requirements](requirements.md#implemented).

Checked against the code on 26 December 2026.

- [Vision](vision.md): what it is for
- [Roadmap](roadmap.md): what is done, and what comes next

## At a glance

| Part | Choice | Version |
| --- | --- | --- |
| Language | TypeScript, strict, for page and server | 7.1 |
| Page | React | 19.3 |
| Drawing | PixiJS, preferring WebGL | 8.24 |
| Video | Mediabunny, with the browser's own H.264 and AAC encoders | 1.66 |
| Sound | Web Audio, built into the browser | |
| Checking data | Zod, on both sides | 4.6 |
| Server | Node.js, without a web framework | 22.12+ in version 22, 24, or 26+ |
| Development and build | Vite, which also runs the local API | 8.4 |
| Tests | Vitest | 5.1 |
| Lip-sync | Rhubarb Lip Sync, a separate program, optional | 1.14 |
| Storage | JSON and media files on disk | |

The page and server depend on only five packages: `react`, `react-dom`, `pixi.js`, `mediabunny` and `zod`. Exact versions are in [package.json](../package.json) and its lock file.

## Why these choices

| Choice | Why | What it costs |
| --- | --- | --- |
| **The browser draws and encodes** | Preview and export share the same code, so they match. No video program to install. | Export needs a browser with H.264 and AAC encoders. The video is built in memory. |
| **A small local server** | Keys stay out of the page, files are ordinary files, and other websites are refused. | Someone has to start it. |
| **The API runs inside the Vite dev server** | One command starts everything. | There is no production server. `npm run build` makes only the page. |
| **Files instead of a database** | Easy to copy, back up and read. One cartoon is one folder. | Listing reads every project. There are no queries across cartoons. |
| **One document per cartoon** | Undo, saving, AI edits and export all work on the same thing. | Changing the format needs an upgrade step. |
| **Zod for the project and for AI answers** | One definition gives the types, the checks and the JSON schema sent to models. | |
| **Plug-ins for AI services** | No tie to one company. Local models work too. | Each service has its own limits to handle. |
| **Plain CSS and own components** | Few dependencies and full control of the editor. | Everything is written by hand. |

## AI services

| Plug-in | Text | Voices | Pictures | Web search | Search by meaning |
| --- | :-: | :-: | :-: | :-: | :-: |
| OpenRouter | ✓ | ✓ | ✓ | ✓ | ✓ |
| Google AI Studio | ✓ | ✓ | ✓ | | ✓ |
| OpenAI-compatible | ✓ | ✓ | ✓ | | ✓ |
| Demo, offline and free | ✓ | ✓ | ✓ | ✓ | ✓ |

The demo gives made-up answers. What an OpenAI-compatible service can really do depends on the service. Google's web search is left out on purpose, because its terms do not allow the results to be kept and reused.

Each cartoon has its own model for each of eight jobs: Researcher, Writer, Director, Translator, Voice, Background artist, Drawing artist and Illustrator. Models are suggested by fixed rules from published test results and prices, not by AI.

Google does not publish prices in its model list, so they are kept by hand in [knownModels.ts](../server/providers/knownModels.ts). Checking that file is regular upkeep.

## Rules for every spec

A spec that breaks one of these must say so and explain why.

1. **The project document is the only source** of what is shown and exported.
2. **Edits are pure functions** that return a new project and go through `OpenProject.update()`.
3. **A picture depends only on the project and the time.** No clocks, no true randomness, no earlier frames.
4. **AI fills in forms.** Its answers are checked against a schema, then turned into project content by code. It never writes project data directly.
5. **A request that may have been charged is not repeated automatically**, and its result is saved before anything else can go wrong. The one exception is a single correction when an answer does not fit its form.
6. **Every request that may cost something is noted** in the usage record, without what was asked or answered.
7. **Keys never reach the page**, a project folder or an error message.
8. **A change to the format needs an upgrade step and a test** with a project in the old format. Optional new fields do not.
9. **Code shared with the server must not depend on the browser.**
10. **Tests need no key and cost nothing.** Use the demo or a stand-in service.
11. **A new dependency needs a reason** in the spec: what it replaces, its size and its licence.

## Conventions

- Names and comments say why, in plain words. So do messages to the user.
- Words in the interface are short, and never blame the user.
- Commit messages start with what changes for the user, such as "Let characters look at us".
- There is no linter or formatter. The type checker is strict and refuses unused code.

## Checking a change

```sh
npm run typecheck
npm test
```

On 26 December 2026 the type check passed, and so did all 428 tests in 27 files. The tests also check these documents: links, totals, IDs and the names of tests.

GitHub runs the same after every push and for pull requests, on Windows, and shows the result beside the commit. See [Automatic checks](features/19-automatic-checks/plan.md). A version tag runs them too, and then makes a draft release. See [How to release a version](releases/README.md).

**Not covered by automatic tests:** drawing on the canvas, playback, export and the screens. The check after each export and the sync test on the home page help, but someone has to run them.

## Regular upkeep

| What | When |
| --- | --- |
| Google's models and prices in [knownModels.ts](../server/providers/knownModels.ts), last checked on 24 December 2026 | Monthly, and when Google announces a change |
| Dependencies | Monthly, with the type check, the tests and one checked export |
| [Requirements](requirements.md) and [roadmap](roadmap.md) | When a spec is finished, or an idea is accepted |

## Known limits

| Limit | Effect |
| --- | --- |
| No production server | The studio runs only from its source folder |
| The lip-sync download is for Windows only | On other systems it has to be set up by hand |
| Rhubarb recognises words only in English | Other languages go by sounds alone |
| Export needs H.264 and AAC in the browser | Some browsers and systems cannot export |
| The server has no login | It must stay on this computer |
| Tried on Windows only | Nobody has checked yet that it works on Mac and Linux |

## Not decided yet

| Question | Needed for |
| --- | --- |
| How to run without the dev server: a small Node server, or a desktop app | [R10](requirements.md#r10-start-without-the-source-code) |
| How to test drawing and export in a real browser | [R4](requirements.md#r4-test-drawing-and-export) |
