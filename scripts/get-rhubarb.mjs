/**
 * Fetches Rhubarb Lip Sync, which works out mouth shapes from recorded speech.
 * It is free (MIT licence), runs offline, and lives in tools/. Run once:
 *   npm run setup:lipsync
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const VERSION = '1.14.0';
const NAME = `Rhubarb-Lip-Sync-${VERSION}-Windows`;
const URL = `https://github.com/DanielSWolf/rhubarb-lip-sync/releases/download/v${VERSION}/${NAME}.zip`;
/** Anything other than this exact file is refused. */
const SHA256 = '62fa416a8d5e382a3828ee4bef358ce520d0b4cabdeaea75a7ac266d098d1fe3';

if (process.platform !== 'win32') {
  console.error('This script fetches the Windows version. Get yours from https://github.com/DanielSWolf/rhubarb-lip-sync/releases and set RHUBARB_PATH.');
  process.exit(1);
}
const folder = join(import.meta.dirname, '..', 'tools', 'rhubarb');
const program = join(folder, NAME, 'rhubarb.exe');
if (existsSync(program)) {
  console.log('Lip-sync is already set up.');
  process.exit(0);
}
const zip = join(folder, 'rhubarb.zip');
const isRight = (data) => createHash('sha256').update(data).digest('hex') === SHA256;

await mkdir(folder, { recursive: true });
let data = await readFile(zip).catch(() => null);
if (!data || !isRight(data)) {
  console.log(`Downloading ${URL} (87 MB)…`);
  const response = await fetch(URL);
  if (!response.ok) throw new Error(`The download failed: ${response.status}`);
  data = Buffer.from(await response.arrayBuffer());
  if (!isRight(data)) throw new Error('The downloaded file is not the expected one, so it was not used.');
  await writeFile(zip, data);
}
// Windows' own tar reads zip files; the one that comes with Git does not.
execFileSync(join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe'), ['-xf', zip, '-C', folder]);
await rm(zip);
console.log(`Lip-sync is ready: ${program}`);
