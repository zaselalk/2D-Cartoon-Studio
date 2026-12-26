# F20 Releases: plan

[Requirement](requirement.md) · **Plan** · [Validation](validation.md) · [All requirements](../../requirements.md)

Written before building, and corrected afterwards where something turned out differently. What GitHub does was read in its documentation on 26 December 2026, and has not been tried yet.

## Decided first

The user agreed to both on 26 December 2026.

| Question | Answer |
| --- | --- |
| Should the checks also run on changes sent by other people? They run only on pushes to this repository now, so a pull request from a fork shows no result. | **Yes, in the same work,** because the same file changes. It is not part of releasing, so it changes F19.1 and what F19 leaves out, and not this feature |
| Should a published release be locked, so that its tag and files can never be changed? | **Yes.** People can then trust what a number stands for, and the notes can still be corrected. The user turns it on in GitHub's settings. The price: a bad version cannot be replaced, only followed by a new one |

## How it works

For the maintainer:

1. Raise the version with `npm version 0.2.0 --no-git-tag-version`, which changes `package.json` and its lock file. The first release keeps 0.1.0.
2. Write `docs/releases/v0.2.0.md`, commit and push to `main`.
3. Run `npm run release:check`. It says that all is well, or what is missing.
4. Push the tag: `git tag v0.2.0`, then `git push origin v0.2.0`.
5. Read the draft on GitHub, and publish it.

On GitHub, the tag starts three jobs, one after the other:

1. **Version and notes** runs the same `release:check` with the name of the tag. It takes seconds, so a mistake shows before the long checks.
2. **Checks** calls the workflow of [F19](../19-automatic-checks/plan.md), so there is only one list of checks.
3. **Draft** stops if that version already has a release or a draft. Otherwise it makes the draft with `gh release create --draft --verify-tag` and the file with the notes.

If something fails, nothing has been released. The maintainer removes the tag, corrects the fault and pushes the tag again. If GitHub itself failed, starting the run again is enough.

The version and the notes are read from the commit and not from the folder, because that is what a tag holds. So notes that were written but not committed are refused too.

## The notes

One file for each version, with these headings. `release:check` refuses notes in which one is missing or has nothing under it.

| Heading | What it says |
| --- | --- |
| What is new | What someone can do now. For the first version, what the studio does |
| What does not work yet | Known faults and limits, such as the systems it was not tried on |
| What you need | Node.js, the browser, and how to start |
| How to update | With Git: get the new version and run `npm install`. With a download: also copy `projects/`, `library/` and `exports/` from the old folder. Keys stay where they are, in the user folder |

Links in the notes have to be complete addresses, because GitHub shows them outside the repository.

## Decisions

| Decision | Why |
| --- | --- |
| A tag starts it | It names exactly one state of the code, and pushing it is a decision |
| A draft, not a release | Publishing reaches other people, so a person does it. GitHub also recommends it for locked releases |
| Notes in the repository, written by hand | They are read by people who use the studio. They can be corrected before the release, like any document |
| The rules are in a script, not in the workflow | The same rules run on the maintainer's computer, and can be tested |
| Only the last job may write | A fault in the checks, or in a package they install, cannot change the repository. The last job installs no packages |
| The last job looks for an earlier release, not the first | GitHub shows drafts only to those who may write |
| Version 0.x until the studio starts without the source code | It says honestly that it is early. The middle number goes up for something new, the last one for corrections |
| An ordinary release, not marked as a test version | GitHub shows it on the front page. The notes say that it is early |

## Where it is

| File | What it does |
| --- | --- |
| [.github/workflows/release.yml](../../../.github/workflows/release.yml) | The three jobs |
| [.github/workflows/checks.yml](../../../.github/workflows/checks.yml) | Can be called by the release, and does not start by itself on a tag. Otherwise two runs for one tag would stop each other |
| [scripts/release-check.mjs](../../../scripts/release-check.mjs) | The rules in F20.3, for `npm run release:check` |
| [docs/releases/README.md](../../releases/README.md) | How to release, and how versions are numbered |
| [docs/releases/v0.1.0.md](../../releases/v0.1.0.md) | The first notes |
| [tests/releases.test.ts](../../../tests/releases.test.ts) | Tests of the rules |

The project format, what is sent to AI services and what the user pays for AI did not change. No new package was needed, and no [rule for specs](../../tech-stack.md#rules-for-every-spec) is broken.

## Known limits

- The checks do not look at pictures, videos or screens. Before a release, someone has to export a cartoon.
- Until [R10](../../requirements.md#r10-start-without-the-source-code), people need Node.js and `npm install`. R10 then adds its download, with a checksum, to the last job.
- A tag that was refused is public until it is removed.
- Anyone who may push to the repository can start a release. Now that is only the maintainer.
