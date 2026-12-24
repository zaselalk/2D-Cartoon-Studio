/** Projects on disk: projects/<id>/project.json, with assets/ and backups/ beside it. */
import { randomUUID } from 'node:crypto';
import { constants } from 'node:fs';
import { copyFile, cp, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { isOutdated, migrate } from '../src/document/migrate.ts';
import { projectSchema, type Project } from '../src/document/schema.ts';
import { entryOf, isItemId, type LibraryEntry } from '../src/library/items.ts';
import { HttpError } from './errors.ts';

const KEEP_BACKUPS = 10;
const BACKUP_EVERY_MS = 2 * 60_000;

/** Upload types the studio can use, and the extension each is stored under. */
const ASSET_TYPES: Record<string, string> = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp',
  'audio/mpeg': 'mp3', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/flac': 'flac',
};
const TYPE_OF = Object.fromEntries(Object.entries(ASSET_TYPES).map(([type, ext]) => [ext, type]));

/** Holds deleted projects. The leading dot keeps it from being a valid project id. */
const TRASH = '.trash';

const isMissing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === 'ENOENT';

function parse(input: unknown): Project {
  const result = projectSchema.safeParse(migrate(input));
  if (result.success) {
    if (isItemId(result.data.id) !== !!result.data.item) throw new HttpError(400, 'Cartoons and library items are kept apart, and this is a mix of them.');
    return result.data;
  }
  const issue = result.error.issues[0];
  throw new HttpError(400, `The project file is not valid at ${issue.path.join('.') || 'the top level'}: ${issue.message}`);
}

/** Windows refuses to replace a file while another program looks at it, such as a virus scanner, which is over in a moment. */
async function replace(from: string, to: string): Promise<void> {
  for (let tries = 1; ; tries += 1) {
    try {
      return await rename(from, to);
    } catch (error) {
      if (tries >= 8 || !['EPERM', 'EACCES', 'EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')) throw error;
      await sleep(15 * tries);
    }
  }
}

export class ProjectStore {
  /** Reading and saving one project take turns, so the revision check cannot race and no read is in the way of a save. */
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly root: string;

  constructor(root: string) {
    this.root = root;
  }

  private folder(id: string): string {
    // Also what stops an id from pointing outside the projects folder.
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(id)) throw new HttpError(400, 'Not a valid project id.');
    return join(this.root, id);
  }

  private inTurn<T>(id: string, work: () => Promise<T>): Promise<T> {
    const result = (this.queues.get(id) ?? Promise.resolve()).then(work, work);
    const settled = result.catch(() => {});
    this.queues.set(id, settled);
    void settled.then(() => {
      if (this.queues.get(id) === settled) this.queues.delete(id);
    });
    return result;
  }

  list() {
    return this.each(({ id, name, shape, resolution }, updatedAt) => ({ id, name, shape, resolution, updatedAt }));
  }

  /** The library, as it is shown. */
  listItems(): Promise<LibraryEntry[]> {
    return this.each(entryOf);
  }

  /** Something about each project, the latest first. Those that say nothing are left out. */
  private async each<T extends { updatedAt: string }>(describe: (project: Project, updatedAt: string) => T | null): Promise<T[]> {
    const names = await readdir(this.root).catch((error) => {
      if (isMissing(error)) return [];
      throw error;
    });
    const found = await Promise.all(names.map(async (id) => {
      try {
        const project = await this.load(id);
        const { mtime } = await stat(join(this.folder(id), 'project.json'));
        return [describe(project, mtime.toISOString()) ?? []].flat() as T[];
      } catch {
        // One damaged or unrelated folder should not hide the others.
        return [];
      }
    }));
    return found.flat().sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
  }

  /** What each cartoon noted about its own costs before the studio kept one record for all of them. */
  async earlierSpending(): Promise<Pick<Project, 'id' | 'name' | 'spending'>[]> {
    const listed = await Promise.all((await this.list()).map(({ id }) => this.load(id).catch(() => null)));
    return listed.flatMap((p) => (p ? [{ id: p.id, name: p.name, spending: p.spending }] : []));
  }

  load(id: string): Promise<Project> {
    return this.inTurn(id, () => this.read(id));
  }

  private async read(id: string): Promise<Project> {
    const file = join(this.folder(id), 'project.json');
    const text = await readFile(file, 'utf8').catch((error) => {
      throw isMissing(error) ? new HttpError(404, 'That project does not exist.') : error;
    });
    let data: unknown;
    try {
      data = JSON.parse(text);
    } catch {
      throw new HttpError(500, `This project file is damaged. Earlier copies are in ${basename(this.root)}/${id}/backups.`);
    }
    return parse(data);
  }

  async create(input: unknown): Promise<{ revision: number }> {
    const project = parse(input);
    await mkdir(this.root, { recursive: true });
    await mkdir(this.folder(project.id)).catch((error) => {
      throw error.code === 'EEXIST' ? new HttpError(409, 'A project with that id already exists.') : error;
    });
    await this.write(project);
    return { revision: project.revision };
  }

  save(id: string, input: unknown): Promise<{ revision: number }> {
    return this.inTurn(id, async () => {
      const project = parse(input);
      if (project.id !== id) throw new HttpError(400, 'The project id does not match.');
      const current = await this.read(id);
      if (current.revision !== project.revision) {
        throw new HttpError(409, 'This project was changed in another window. Reload to get the latest version.');
      }
      await this.backUp(id);
      await this.keepOriginal(id);
      const revision = project.revision + 1;
      await this.write({ ...project, revision });
      return { revision };
    });
  }

  /** Copies a project with its pictures and sounds, but not its backups. */
  duplicate(id: string): Promise<{ id: string }> {
    return this.inTurn(id, async () => {
      const project = await this.read(id);
      const copy = `${id.replace(/(-[a-z0-9]{8})?(-item)?$/, '')}-${randomUUID().slice(0, 8)}${isItemId(id) ? '-item' : ''}`;
      await mkdir(this.folder(copy));
      await cp(join(this.folder(id), 'assets'), join(this.folder(copy), 'assets'), { recursive: true }).catch((error) => {
        if (!isMissing(error)) throw error;
      });
      // What the original cost was paid once.
      await this.write({ ...project, id: copy, revision: 0, name: `${project.name.slice(0, 75)} copy`, spending: [] });
      return { id: copy };
    });
  }

  /** Deleting only moves a project aside, so it can be brought back. */
  remove(id: string): Promise<{ id: string }> {
    return this.inTurn(id, async () => {
      await mkdir(join(this.root, TRASH), { recursive: true });
      await rename(this.folder(id), join(this.root, TRASH, id)).catch((error) => {
        throw isMissing(error) ? new HttpError(404, 'That project does not exist.') : error;
      });
      return { id };
    });
  }

  restore(id: string): Promise<{ id: string }> {
    return this.inTurn(id, async () => {
      await rename(join(this.root, TRASH, id), this.folder(id)).catch((error) => {
        throw isMissing(error) ? new HttpError(404, 'That project is no longer in the trash.') : error;
      });
      return { id };
    });
  }

  /** Writes to a temporary file first, so a crash never leaves half a project behind. */
  private async write(project: Project): Promise<void> {
    const file = join(this.folder(project.id), 'project.json');
    const temporary = `${file}.${randomUUID().slice(0, 8)}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(project, null, 2));
      await replace(temporary, file);
    } finally {
      await rm(temporary, { force: true });
    }
  }

  /** Before the first save in a newer format, sets aside the file as the older version of the studio wrote it. */
  private async keepOriginal(id: string): Promise<void> {
    const file = join(this.folder(id), 'project.json');
    const data = JSON.parse(await readFile(file, 'utf8'));
    if (!isOutdated(data)) return;
    await copyFile(file, join(this.folder(id), `project.v${data.version}.json`), constants.COPYFILE_EXCL).catch((error) => {
      if (error.code !== 'EEXIST') throw error;
    });
  }

  private async backUp(id: string): Promise<void> {
    const folder = join(this.folder(id), 'backups');
    await mkdir(folder, { recursive: true });
    const existing = (await readdir(folder)).filter((f) => /^\d+\.json$/.test(f)).sort();
    const newest = Number(existing.at(-1)?.slice(0, -5) ?? 0);
    if (Date.now() - newest < BACKUP_EVERY_MS) return;
    await copyFile(join(this.folder(id), 'project.json'), join(folder, `${Date.now()}.json`));
    const extra = existing.slice(0, Math.max(0, existing.length + 1 - KEEP_BACKUPS));
    await Promise.all(extra.map((f) => rm(join(folder, f), { force: true })));
  }

  async addAsset(id: string, contentType: string, data: Buffer): Promise<{ file: string }> {
    const ext = ASSET_TYPES[contentType];
    if (!ext) throw new HttpError(415, 'That file type is not supported. Use PNG, JPEG, WebP, MP3, WAV, OGG, M4A or FLAC.');
    await this.load(id);
    const folder = join(this.folder(id), 'assets');
    await mkdir(folder, { recursive: true });
    const file = `${randomUUID()}.${ext}`;
    await writeFile(join(folder, file), data);
    return { file };
  }

  /** Copies pictures and sounds from another project. A file keeps its name, which no other file ever has. */
  async takeAssets(id: string, from: ProjectStore, fromId: string, files: string[]): Promise<{ files: string[] }> {
    await this.load(id);
    const folder = join(this.folder(id), 'assets');
    await mkdir(folder, { recursive: true });
    for (const file of files) {
      const { path } = await from.asset(fromId, file);
      await copyFile(path, join(folder, file), constants.COPYFILE_EXCL).catch((error) => { if (error.code !== 'EEXIST') throw error; });
    }
    return { files };
  }

  async asset(id: string, file: string): Promise<{ path: string; type: string; size: number }> {
    const type = /^[a-z0-9-]+\.[a-z0-9]+$/.test(file) ? TYPE_OF[file.split('.')[1]] : undefined;
    if (!type) throw new HttpError(404, 'No such file.');
    const path = join(this.folder(id), 'assets', file);
    const { size } = await stat(path).catch((error) => {
      throw isMissing(error) ? new HttpError(404, 'No such file.') : error;
    });
    return { path, type, size };
  }
}
