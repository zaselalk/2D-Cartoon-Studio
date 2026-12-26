/**
 * Says whether this commit can be released, and if not, what to do first:
 *   npm run release:check
 * GitHub runs the same for a version tag, with the name of the tag. Everything is
 * read from the commit and not from the folder, because that is what a tag holds.
 */
import { spawnSync } from 'node:child_process';

/** Every version's notes answer these, each with something under it. */
const HEADINGS = ['What is new', 'What does not work yet', 'What you need', 'How to update'];

const git = (...args) => spawnSync('git', args, { encoding: 'utf8' });
const committed = (file) => {
  const { status, stdout } = git('show', `HEAD:${file}`);
  return status === 0 ? stdout.replaceAll('\r\n', '\n') : undefined;
};
const versionIn = (file) => JSON.parse(committed(file) ?? '{}').version;

const version = versionIn('package.json');
const tag = process.argv[2] ?? `v${version}`;
const faults = [];

if (!/^v(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(tag)) {
  faults.push(`"${tag}" is not a version. Use three numbers, such as v0.2.0.`);
} else {
  if (tag !== `v${version}`) {
    faults.push(`The tag is ${tag}, but package.json says ${version}. Use the tag v${version}, or run "npm version ${tag.slice(1)} --no-git-tag-version" and commit it.`);
  }
  const locked = versionIn('package-lock.json');
  if (locked !== version) faults.push(`package-lock.json says ${locked}, but package.json says ${version}. Run "npm install" and commit both.`);

  const file = `docs/releases/${tag}.md`;
  const notes = committed(file);
  if (notes === undefined) {
    faults.push(`${file} is not there. Write the notes and commit them.`);
  } else {
    const sections = new Map(notes.replace(/<!--[\s\S]*?-->/g, '').split(/^## /m).slice(1).map((s) => [s.split('\n')[0].trim(), s.split('\n').slice(1).join('\n').trim()]));
    for (const heading of HEADINGS) if (!sections.get(heading)) faults.push(`${file} says nothing under "${heading}". Write it and commit it.`);
  }
}
if (git('merge-base', '--is-ancestor', 'HEAD', 'origin/main').status !== 0) {
  faults.push('This commit is not on main at GitHub. Push it to main first.');
}

for (const fault of faults) console.error(process.env.GITHUB_ACTIONS ? `::error::${fault}` : `- ${fault}`);
if (faults.length > 0) {
  console.error(`\n${tag} cannot be released yet.`);
  process.exit(1);
}
console.log(`${tag} can be released. To make the draft: git tag ${tag}, then git push origin ${tag}`);
