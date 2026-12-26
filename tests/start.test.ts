import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = realpathSync.native(join(import.meta.dirname, '..'));
/** As some terminals write it, such as the one in VS Code. */
const small = root.replace(/^[A-Z]:/, (drive) => drive.toLowerCase());
/** These tests must not look like part of the run they are started from, nor report to GitHub or in colour. */
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(VITEST|NODE_ENV|GITHUB_|FORCE_COLOR)/.test(name))),
  NO_COLOR: '1',
};

function start(...args: string[]) {
  const { status, stdout, stderr } = spawnSync(process.execPath, args, { cwd: small, env, encoding: 'utf8' });
  return { status, said: stdout + stderr };
}

describe.runIf(process.platform === 'win32')('starting the tests from a small drive letter', () => {
  it('works with npm test, which passes on what was typed', () => {
    const { status, said } = start('scripts/test.mjs', 'tests/freeLimits.test.ts');
    expect(said).toMatch(/1 passed \(1\)/);
    expect(status).toBe(0);
  }, 60_000);

  it('says what to do when they are started another way', () => {
    const { status, said } = start('node_modules/vitest/vitest.mjs', 'run', 'tests/freeLimits.test.ts');
    expect(said).toContain('Use "npm test", or go to the folder again with a capital letter.');
    expect(status).not.toBe(0);
  }, 60_000);
});
