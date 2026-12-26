/**
 * Starts the tests. On Windows a terminal can be in `c:\…` while the folder is
 * really `C:\…`. Vitest then loads itself twice and every test file fails, so
 * this goes to the folder as it is really written first. Anything typed after
 * `npm test --` is passed on.
 */
import { spawnSync } from 'node:child_process';
import { realpathSync } from 'node:fs';
import { join } from 'node:path';

const folder = realpathSync.native(process.cwd());
const vitest = join(folder, 'node_modules', 'vitest', 'vitest.mjs');
const { status, error } = spawnSync(process.execPath, [vitest, 'run', ...process.argv.slice(2)], { cwd: folder, stdio: 'inherit' });
if (error) throw error;
process.exit(status ?? 1);
