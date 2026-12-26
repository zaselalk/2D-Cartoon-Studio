# Contributing

Thank you for wanting to help. 2D Cartoon Studio is a very early version, so there is a lot to improve, and small changes count.

You do not have to write code. You can also:

- [Report a fault](https://github.com/zaselalk/2D-Cartoon-Studio/issues/new?template=fault.yml)
- [Suggest an idea](https://github.com/zaselalk/2D-Cartoon-Studio/issues/new?template=idea.yml)
- Try the studio on a Mac or on Linux and tell us what happens. So far it has only been tried on Windows
- Correct a document, or make it clearer

Found a security problem? Please do not open an issue. [Tell us in private](SECURITY.md) instead.

By taking part, you agree to the [code of conduct](CODE_OF_CONDUCT.md).

## Set it up

You need Git, [Node.js and a suitable browser](README.md#getting-started). You do not need an AI key.

1. Fork the repository on GitHub, then get your copy:

   ```sh
   git clone https://github.com/<your-name>/2D-Cartoon-Studio.git
   cd 2D-Cartoon-Studio
   npm install
   npm run dev
   ```

2. Open <http://localhost:5173>, choose **New cartoon** and then **A sample**.
3. Choose **Export video**. The sample has no voices, so the studio tells you, and you choose **Export anyway**. If the video is ready and all checks passed, everything works.

**It costs nothing.** The offline demo stands in for every AI job, and the tests use stand-ins too. If you add a real AI service, you pay that service for what you ask for.

Your cartoons go into `projects/` and your keys into `.cartoon-studio` in your user folder. Git ignores the first, and the second is outside the repository. Never put a key in an issue, a commit or a test.

## Which path to take

| Your change | What to do first |
| --- | --- |
| A mistake in a document, or a small fix that makes the studio do what it should | Nothing. Open a pull request |
| Something from the [requirements](docs/requirements.md#to-be-implemented) | Open an issue or comment on it, so that two people do not build the same thing. Then write a spec |
| A new idea | [Suggest it](https://github.com/zaselalk/2D-Cartoon-Studio/issues/new?template=idea.yml) and wait for an answer before you build it |
| Anything that changes the project format, what is sent to AI services, or what people pay for | Always a spec, however small the change |

Please ask before starting something large. It is a pity to turn down finished work because it does not fit the [vision](docs/vision.md).

## How specs work

A spec says what a feature does before it is built, so that we disagree early and cheaply. It is a folder in [docs/features/](docs/features/README.md) with three short documents:

- **`requirement.md`**: what someone can do afterwards
- **`plan.md`**: how it will be built
- **`validation.md`**: how we know that it works

[The work queue](docs/features/15-work-queue/requirement.md) is a good example to follow.

1. Open a pull request with only the spec.
2. We talk about it there. Building starts when it is agreed on.
3. Build it, with a test for each requirement, or a check by hand where a test is not possible.
4. Fill in the validation, and update the documents that the change makes wrong.

[How we work from specs](docs/features/README.md) has the details.

## Where to add things

[Extending the studio](docs/architecture.md#19-extending-the-studio) describes each of these step by step.

| To add | Start in | Good to know |
| --- | --- | --- |
| **An AI service** | [server/providers/](server/providers/) | Services that work like OpenAI need no code. Others need one `ProviderAdapter`, listed in [index.ts](server/providers/index.ts) |
| **A kind of element**, such as a character or a thing | [src/elements/](src/elements/) | What you write in `told` is what AI is told it can use, so never promise more than the studio can show |
| **Something to do with an element**, in the menus | [elementActions.ts](src/editor/elementActions.ts) | The bar in the picture and all the menus use this one list |

**A movement for characters**, such as clapping, touches several places:

1. Add its name to `ACTIONS` in [schema.ts](src/document/schema.ts).
2. Say it in words in `ACTION_WORDS`, and pose it in the `switch` further down, both in [character.ts](src/elements/character.ts). It has to look right from the side and facing us.
3. Name it for the timeline in `ACTION_LABELS` in [labels.ts](src/editor/labels.ts).
4. The Director can now use it. If it should also be offered for lines in which nothing can be seen yet, add it to `GESTURES` in [replies.ts](src/ai/replies.ts).

After the first step, `npm run typecheck` points to the second and the third.

A new service, kind of element or movement changes what the studio can do, so each of them starts with a spec.

## Rules for the code

Read the [rules for every spec](docs/tech-stack.md#rules-for-every-spec) before you change code. The ones that newcomers meet first:

- A picture depends only on the project and the time. No clocks and no randomness, or the video will not match the preview.
- Edits are functions that return a new project, and go through `OpenProject.update()`. That is what makes undo work.
- Cartoons that people have already made must still open and look the same.
- A new dependency needs a good reason.

There is no linter or formatter. Follow the style of the code around you, and use plain English and British spelling, as in "colour".

## Check your change

```sh
npm run typecheck
npm test
```

No test looks at the screens, drawing, playback or export. If you changed one of these, try it in the browser. For anything that changes what is drawn, also export a cartoon and see that all checks pass.

The tests also check the documents: links, totals, IDs and the names of tests. For only some of the tests, use `npm test -- tests/edit.test.ts`.

## Open a pull request

- Make it from a branch in your fork to `main`, with one change in each pull request.
- Start commit messages with what changes for the user, such as "Let characters look at us".
- Say what you tested and what you did not. That is more useful than a promise that it works.
- Add a picture or a short video if something looks different.

GitHub runs the same checks on your pull request. If it is your first, they start after the maintainer has allowed it.

Leave the version number as it is. The maintainer raises it for each [release](docs/releases/README.md).

One person looks after this project in their own time, so an answer can take a while.

**If you used an AI tool,** that is fine. Tools such as Claude Code read [AGENTS.md](AGENTS.md) by themselves. You are still the author: read every line, test it, and be able to explain it.

## Licence

What you contribute is published under the [MIT licence](LICENSE), like the rest of the studio. Only add code, pictures and sounds that you made yourself or whose licence allows this, and say where they come from.
