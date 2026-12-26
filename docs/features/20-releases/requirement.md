# F20 Releases: requirement

**Requirement** · [Plan](plan.md) · [Validation](validation.md) · [All requirements](../../requirements.md)

**Status:** ⬜ To be implemented. Built, and waiting for its first try on GitHub. Comes from [R22](../../requirements.md#r22-release-numbered-versions), Release numbered versions.

## Goal

People can get a numbered version of the studio that passed all checks, and read what is new, what does not work yet and how to keep their cartoons when they update. Making one takes the maintainer a few minutes, and nothing goes out by itself.

**Serves:** Built in the open, in the [vision](../../vision.md#what-open-source-means-here).

## Requirements

| ID | Requirement |
| --- | --- |
| F20.1 | Pushing a version tag, such as `v0.2.0`, makes a draft release with that name and its notes. The public sees it only after the maintainer has read it and published it. |
| F20.2 | The code of that tag first passes the same checks as every push. If one fails, there is no draft. |
| F20.3 | There is no draft if the tag is not a version number, differs from the version of the studio, is not on `main`, or has no complete notes. A message says which, and what to do. |
| F20.4 | One command checks the same on the maintainer's computer, before anything is pushed. |
| F20.5 | The notes of each version say what is new, what does not work yet, what is needed to run it, and how to update without losing cartoons. |
| F20.6 | Releasing the same version again never makes a second release and never changes the first. A message says so. |
| F20.7 | Only the step that makes the draft can change anything on GitHub. No step needs a key, or sends anything to an AI service. |

## Not included

- A download that runs without Node.js and the source code ([R10](../../requirements.md#r10-start-without-the-source-code)). Until then a release holds the source code, which GitHub adds by itself
- Checks on Mac and Linux ([R21](../../requirements.md#r21-open-the-project-to-others))
- Telling people inside the studio that there is a new version. The studio contacts only the AI services that the user added
- Publishing without a person, regular test versions, and packages for app stores or npm
- Notes written by AI or from the list of commits
