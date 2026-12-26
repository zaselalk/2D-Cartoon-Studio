# How to release a version

For the person who looks after the project. Everyone else finds the versions on the [releases page](https://github.com/zaselalk/2D-Cartoon-Studio/releases).

## Which number

| Change | Example |
| --- | --- |
| Only corrections | 0.1.0 becomes 0.1.1 |
| Something new, or a change people have to know about | 0.1.1 becomes 0.2.0 |

It stays below 1.0 until the studio [starts without the source code](../requirements.md#r10-start-without-the-source-code). A number is never used twice.

## Before the release

1. Raise the version. This changes `package.json` and its lock file:

   ```sh
   npm version 0.2.0 --no-git-tag-version
   ```

2. Write the notes in this folder, in a file such as `v0.2.0.md`. Take [the last ones](v0.1.0.md) as an example, and keep the four headings. Start without a title, and write links as complete addresses, because GitHub shows the notes outside the repository.
3. Change the version in the [readme](../../README.md) and the [roadmap](../roadmap.md).
4. Export a cartoon and look at it. No automatic check does this.
5. Commit, push to `main`, and check:

   ```sh
   npm run release:check
   ```

   It says that the version can be released, or what to do first.

## The release

1. Push the tag:

   ```sh
   git tag v0.2.0
   git push origin v0.2.0
   ```

2. Wait for the **Release** run on the [Actions page](https://github.com/zaselalk/2D-Cartoon-Studio/actions). It checks everything again and makes a draft.
3. Read the draft on the [releases page](https://github.com/zaselalk/2D-Cartoon-Studio/releases), and publish it. Until then, only people who can change the repository see it.

## If something goes wrong

| What happened | What to do |
| --- | --- |
| The run failed because of a fault | Nothing was released. Remove the tag with `git push origin --delete v0.2.0` and `git tag -d v0.2.0`, correct the fault, and push the tag again |
| The run failed because GitHub had a problem | Start the run again |
| The draft is wrong | Delete the draft, then do the same as after a fault |
| The notes of a published version are wrong | Correct them on GitHub and in this folder |
| A published version is broken | Release a new one with a higher number. A published version is never replaced |
