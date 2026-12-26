# Instructions for coding agents

2D Cartoon Studio turns an idea into a short 2D cartoon, on the user's own computer. We work from written specs: what a feature must do is agreed on before it is built, and the documents always match the code.

## Where to look

| Question | Document |
| --- | --- |
| Why does the studio exist, and what will it never be? | [Vision](docs/vision.md) |
| What does it do now, what is still to come, why, and in which order? | [Requirements](docs/requirements.md) |
| What do we tell people about what comes next? | [Roadmap](docs/roadmap.md) |
| Which rules must the code follow? | [Tech stack](docs/tech-stack.md#rules-for-every-spec) |
| How does one feature work, and how is it checked? | Its folder in [docs/features/](docs/features/) |
| How do the parts fit together? | [Architecture](docs/architecture.md), partly out of date until [R2](docs/requirements.md#r2-bring-the-documents-up-to-date) is done |

If a document and the code disagree, the code shows what happens today. Say so, and correct the document as part of the work, or ask if the code may be what is wrong.

## Which path to take

| The work | What to do |
| --- | --- |
| A new feature, or a planned item (R1, R2 and so on) | Write a spec, as below |
| Anything that changes the project format, what is sent to AI services, or what the user pays for | Always write a spec, or change the one of that feature |
| Other changes to how a finished feature behaves | Change its requirement, plan and validation in the same commit as the code |
| A small fix that brings the code back to its requirement | No spec. Add a test that fails without the fix |
| An idea that is not in the requirements | Suggest it first. The user decides whether it gets a number |

## Building a feature

1. **Read** the item in the requirements, the vision and the folders of the features it touches. Check that it is not waiting for another item.
2. **Write the spec** in `docs/features/<next number>-<short-name>/`, as three files. In `requirement.md`, set the status to `⬜ To be implemented` and name the item it comes from.
3. **Stop and ask the user to agree** to the spec. Write no code for the feature before that. Put anything that has to be decided first in the plan, with your recommendation.
4. **Build** in small steps. Every requirement gets a test, or a check by hand if a test is not possible.
5. **Check** the work, as below.
6. **Finish** the documents:
   - Fill in `validation.md`, and set the status to `✅ Implemented`.
   - In the requirements, move the item from To be implemented to Implemented, with its new IDs, and correct the totals at the top.
   - In the roadmap, take the item off the plans, and add it to What works today if people will notice it. It is written for people who use the studio, so leave out how things are built.
   - Correct the architecture and the user guide where they changed.

## The three files

Follow [the work queue](docs/features/15-work-queue/requirement.md) for headings, links and tables.

- **`requirement.md`** says what the user can do, not how it is built: the goal, the promise in the vision it serves, numbered requirements, and what is not included. Each requirement can be checked, and those about failure are written down too.
- **`plan.md`** says how: how it works, decisions with their reasons, the files, and known limits. It names any rule in the tech stack that it affects.
- **`validation.md`** says how we know: the real test names for each requirement, checks by hand, and what is not covered.

IDs look like `F19.1`: the number of the folder, then of the requirement. An ID is never used again for something else.

**Be honest in the validation.** Name a test only if it exists and really checks that requirement. If it checks a part, say which part is missing. Fill in "Last done" only for a check that was really done.

## Rules for the code

Read the [rules for every spec](docs/tech-stack.md#rules-for-every-spec) before changing code. A plan that breaks one must say so and explain why. The [conventions](docs/tech-stack.md#conventions) cover names, comments and messages.

## Checking your work

```sh
npm run typecheck
npm test
```

- Run both before saying that something is finished, and report failures as they are.
- Start the tests with `npm test`, not with Vitest directly. For some of them, use `npm test -- tests/edit.test.ts`.
- GitHub runs the same checks after every push. If you pushed, look at the result.
- No test covers drawing on the canvas, playback, export or the screens. If you changed one of these, try it in the browser with `npm run dev`, or say clearly that you did not.
- `npm test` also checks the documents: links, totals, IDs, and whether the tests named in a validation exist.

## Take care

- **Never spend the user's money.** Use the demo or a stand-in service. Send a request to a paid service only when the user asks for exactly that.
- **`projects/`, `library/` and `exports/` hold the user's own work,** and Git does not keep them. Never delete or change what is in them to test something. Make a new cartoon instead.
- **Never read out, copy or commit keys.** They are in `~/.cartoon-studio/settings.json`.
- **Commit or push only when the user asks.** A message starts with what changes for the user, such as "Let characters look at us".

## How to write

Use plain English and short sentences, in the documents as well as in the studio. Write headings like sentences, and use British spelling, as in "colour". Say what is not known instead of guessing.
