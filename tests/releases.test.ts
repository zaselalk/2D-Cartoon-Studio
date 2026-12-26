import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const { version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
const NOTES = 'Early.\n\n## What is new\n\nIt waves.\n\n## What does not work yet\n\nIt cannot sit.\n\n## What you need\n\nNode.js.\n\n## How to update\n\nCopy your cartoons.\n';

const folders: string[] = [];
afterEach(() => { for (const folder of folders.splice(0)) rmSync(folder, { recursive: true, force: true }); });

const without = (pattern: RegExp) => Object.fromEntries(Object.entries(process.env).filter(([name]) => !pattern.test(name)));

/** A repository with one commit that is ready to be released as 0.2.0, but for what is changed. `null` leaves a file out. */
function repository(changes: Record<string, string | null> = {}, pushed = true) {
  const folder = mkdtempSync(join(tmpdir(), 'release-'));
  folders.push(folder);
  const git = (...args: string[]) => {
    const { status, stderr } = spawnSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', ...args], { cwd: folder, env: without(/^GIT_/), encoding: 'utf8' });
    if (status !== 0) throw new Error(stderr);
  };
  const files = { 'package.json': '{"version":"0.2.0"}', 'package-lock.json': '{"version":"0.2.0"}', 'docs/releases/v0.2.0.md': NOTES, ...changes };
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'Start');
  if (!pushed) git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  for (const [file, text] of Object.entries(files)) {
    if (text === null) continue;
    mkdirSync(dirname(join(folder, file)), { recursive: true });
    writeFileSync(join(folder, file), text);
  }
  git('add', '.');
  git('commit', '-q', '-m', 'Version');
  if (pushed) git('update-ref', 'refs/remotes/origin/main', 'HEAD');
  return folder;
}

function check(folder: string, ...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [join(root, 'scripts', 'release-check.mjs'), ...args], { cwd: folder, env: without(/^(GIT_|GITHUB_)/), encoding: 'utf8' });
  return { status, said: stdout + stderr };
}
/** What is said about something that must be refused. */
function refused(folder: string, ...args: string[]) {
  const { status, said } = check(folder, ...args);
  expect(status).toBe(1);
  expect(said).toContain('cannot be released yet');
  return said.split('\n').filter((l) => l.startsWith('- '));
}

describe('checking a release', { timeout: 30_000 }, () => {
  it('lets a complete version through, with and without the name of the tag', () => {
    const folder = repository();
    expect(check(folder)).toEqual({ status: 0, said: expect.stringContaining('git push origin v0.2.0') });
    expect(check(folder, 'v0.2.0').status).toBe(0);
  });

  it('refuses a tag that is not a version', () => {
    const folder = repository();
    for (const tag of ['0.2.0', 'v0.2', 'v0.2.0-try', 'v0.02.0', 'version']) expect(refused(folder, tag)).toEqual([expect.stringContaining(`"${tag}" is not a version`)]);
  });

  it('refuses a tag or a lock file with another version', () => {
    expect(refused(repository({ 'docs/releases/v0.3.0.md': NOTES }), 'v0.3.0')).toEqual([expect.stringContaining('package.json says 0.2.0')]);
    expect(refused(repository({ 'package-lock.json': '{"version":"0.1.0"}' }))).toEqual([expect.stringContaining('package-lock.json says 0.1.0')]);
  });

  it('refuses a commit that is not on main', () => {
    expect(refused(repository({}, false))).toEqual([expect.stringContaining('Push it to main first')]);
  });

  it('refuses notes that are missing or not committed', () => {
    const folder = repository({ 'docs/releases/v0.2.0.md': null });
    mkdirSync(join(folder, 'docs/releases'), { recursive: true });
    writeFileSync(join(folder, 'docs/releases/v0.2.0.md'), NOTES);
    expect(refused(folder)).toEqual([expect.stringContaining('docs/releases/v0.2.0.md is not there')]);
  });

  it('refuses notes with a heading that is missing or empty', () => {
    const notes = (text: string) => refused(repository({ 'docs/releases/v0.2.0.md': text }));
    expect(notes(NOTES.replace('## What you need\n\nNode.js.\n\n', ''))).toEqual([expect.stringContaining('"What you need"')]);
    expect(notes(NOTES.replace('It cannot sit.', '<!-- Say what is missing -->'))).toEqual([expect.stringContaining('"What does not work yet"')]);
    expect(notes(NOTES.replace('Copy your cartoons.', ''))).toEqual([expect.stringContaining('"How to update"')]);
  });

  it('has complete notes for the version of the studio', () => {
    const notes = readFileSync(join(root, 'docs', 'releases', `v${version}.md`), 'utf8');
    const file = `docs/releases/v${version}.md`;
    const numbered = JSON.stringify({ version });
    expect(check(repository({ 'package.json': numbered, 'package-lock.json': numbered, [file]: notes })).said).toContain('can be released');
  });
});
