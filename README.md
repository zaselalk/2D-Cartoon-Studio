# 2D Cartoon Studio

Make short 2D cartoons on your own computer, from an idea to a finished MP4. AI can write the script, stage the scenes, speak the lines and paint the backgrounds. You approve each step and can change everything by hand on a timeline.

The studio runs in your browser, with a small server on your computer that keeps your cartoons and AI keys.

> [!WARNING]
> **Version 0.1.0, a very early version.** The whole path works, from an idea to a checked video, but expect rough edges, missing features and changes. Keep copies of cartoons you care about. See [what is still missing](#early-version).

![The editor, with scenes at the top left, the timeline below, settings in the middle and the preview on the right](docs/media/editor.webp)

## Made with the studio

These are real cartoons made with the studio, with script, voices and art made by AI. The clips are short and silent.

| Light House | Doctor | Sigiriya |
| :---: | :---: | :---: |
| <img src="docs/media/light-house.webp" width="240" alt="A child climbs the lighthouse stairs with a lantern, and the light comes back on over the sea"> | <img src="docs/media/doctor.webp" width="240" alt="A doctor explains how much sugar is in a soda, then points at fruit and water"> | <img src="docs/media/sigiriya.webp" width="240" alt="A king with a crown stands before the rock of Sigiriya and its lion gate"> |
| A funny story, acted out with a narrator | A host who explains | History, with dates on screen |
| [Watch it with sound](docs/media/light-house.mp4) (34 s) | [Watch it with sound](docs/media/doctor.mp4) (31 s) | |

## How it works

| 1. Read and change the script | 2. Check the storyboard |
| --- | --- |
| ![The script step, with characters and lines that can be changed](docs/media/script.webp) | ![The storyboard step, with a picture and a description for each line](docs/media/storyboard.webp) |
| **3. Make the voices and art** | **4. Edit, then export a checked video** |
| ![The art step, with each background beside its description](docs/media/art.webp) | ![A finished video, with the note that all checks passed](docs/media/export.webp) |

## What it does

- **From idea to video.** Idea, script, models, storyboard, voices and art, then editing. You can also start from a sample or an empty scene and use no AI at all.
- **Timeline editor.** Lines, actions, expressions, camera shots, sounds and music, with undo and redo.
- **More than characters.** Narrators, things, full-screen pictures, on-screen text and layered backgrounds.
- **Drawings by AI.** Things can be drawn from simple shapes, then changed in words or recoloured.
- **Facts first.** For a cartoon about something real, you approve the facts before the script is written.
- **Captions.** Words appear a few at a time, for people who watch without sound.
- **Library.** Keep characters, things, places, pictures and art guides, and use them in other cartoons.
- **Several languages.** Translate a cartoon, voice each language and export each one.
- **Lip-sync.** Mouths follow the recorded speech, and you can correct them.
- **Your choice of AI.** OpenRouter, Google AI Studio, OpenAI, or any compatible service, including Ollama and LM Studio on your own computer. Each cartoon has its own model for each job.
- **Costs in view.** One page shows what every AI request cost, by cartoon, model and job.
- **Checked exports.** Every video is decoded again and compared with the preview.

Videos are 30 frames per second, vertical (9:16), widescreen (16:9) or square, in 720p, 1080p or 4K.

## Early version

What to expect from 0.1.0:

- **Simple acting.** Characters walk, climb, point, wave and have six faces. They cannot sit, sleep, run or hold things yet, so a lantern floats beside the hand.
- **No sound effects or music of its own.** You can add your own files.
- **Fixed light and no weather.** Light is part of the painted background.
- **Runs from the source code only.** There is no installer.
- **Tested on Windows.** The rest may work on Mac and Linux, but the lip-sync setup does not.
- **The project format may change.** Cartoons from earlier versions are upgraded when you open them, and the original file is kept.

The [roadmap](docs/roadmap.md) says what comes next.

## Getting started

You need:

- [Node.js](https://nodejs.org) 22.12 or later in version 22, version 24, or version 26 or later
- A browser that can encode H.264 video and AAC sound, such as a current Chrome or Edge on Windows

```sh
npm install
npm run setup:lipsync   # optional, Windows only, downloads 87 MB
npm run dev
```

Then open <http://localhost:5173>. The studio always uses port 5173 and will not start if something else is using it.

Choose **New cartoon** to begin. Without an AI service, a free offline demo stands in for every job. It gives the same sample script whatever your idea is, and its voices only mumble. To use real AI, choose **AI services** and add one.

The [user guide](docs/user-guide.md) explains each step.

### Lip-sync

The studio uses [Rhubarb Lip Sync](https://github.com/DanielSWolf/rhubarb-lip-sync), which is free and works offline. `npm run setup:lipsync` downloads the Windows version into `tools/`.

On other systems, [download Rhubarb yourself](https://github.com/DanielSWolf/rhubarb-lip-sync/releases) and set `RHUBARB_PATH` to the program before you start the studio. Without Rhubarb, mouths open and close with the loudness of the voice.

## Where your work is kept

| What | Where |
| --- | --- |
| Cartoons, with their pictures, sounds and backups | `projects/` |
| Deleted cartoons | `projects/.trash/` |
| Library of characters, things, places, pictures and art guides | `library/` |
| Exported videos | `exports/` |
| AI services and their keys | `.cartoon-studio/settings.json` in your user folder |
| Record of AI requests and costs | `.cartoon-studio/usage.jsonl` in your user folder |

Git ignores `projects/`, `library/` and `exports/`, so back them up yourself.

AI keys are stored as plain text. They are kept away from the cartoons, so sharing a cartoon's folder does not share a key, and the page never gets them back from the server. See [AI and privacy](docs/user-guide.md#ai-and-privacy) for what is sent to AI services.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Starts the studio |
| `npm test` | Runs the tests |
| `npm run typecheck` | Checks the types |
| `npm run build` | Checks the types and builds the page into `dist/` |
| `npm run setup:lipsync` | Downloads Rhubarb Lip Sync for Windows |
| `npm run release:check` | Says whether this version can be [released](docs/releases/README.md) |

`npm run build` makes only the page. The server that saves cartoons and talks to AI is part of `npm run dev`, so the files in `dist/` do not work by themselves.

## Problems

**"The tests cannot run from c:\…"** On Windows, some terminals write the drive with a small letter, as VS Code can. Use `npm test`, which takes care of it, or go to the folder again with a capital letter, for example `cd "C:\path\to\the\project"`.

**"This browser cannot encode…" when exporting.** Try a lower resolution, or another browser.

**"This project was changed in another window."** The cartoon is open twice. Reload to get the latest version.

**A cartoon is damaged or was changed by mistake.** Earlier copies are in `projects/<cartoon>/backups/`. Close the cartoon, then copy one over `project.json`.

## Documents

- [User guide](docs/user-guide.md): making a cartoon, step by step
- [Architecture](docs/architecture.md): how the studio works inside, with diagrams, and how to extend it
- [Vision](docs/vision.md): what the studio is for, and what it will not become
- [Tech stack](docs/tech-stack.md): what it is built with, and why
- [Roadmap](docs/roadmap.md): what is done, and what comes next
- [Releases](https://github.com/zaselalk/2D-Cartoon-Studio/releases): what is new in each version, and how to update

## Built with

TypeScript, React, Vite, [PixiJS](https://pixijs.com) for drawing, [Mediabunny](https://mediabunny.dev) for video, and Zod for checking data.

## Taking part

Reports, ideas, corrections and code are all welcome.

- [Contributor guide](CONTRIBUTING.md): how to set the studio up, test and suggest a change
- [Report a fault or suggest an idea](https://github.com/zaselalk/2D-Cartoon-Studio/issues/new/choose)
- [Security](SECURITY.md): how to report a security problem in private
- [Code of conduct](CODE_OF_CONDUCT.md): how we treat each other

## License

[MIT](LICENSE)

## Developer

Made by **Asela Priyadarshana**.

- Website: [asela.dev](https://asela.dev)
- LinkedIn: [linkedin.com/in/zaselalk](https://www.linkedin.com/in/zaselalk/)
