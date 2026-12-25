/** The studio's local API, mounted under /api on the dev server. */
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { z } from 'zod';
import type { UsageEntry } from '../src/ai/types.ts';
import { isItemId } from '../src/library/items.ts';
import { Ai } from './ai.ts';
import { HttpError, ProviderError, refusalOf } from './errors.ts';
import { lipSync, rhubarbPath } from './lipsync.ts';
import { ProjectStore } from './projects.ts';
import { defaultProviders } from './providers/index.ts';
import type { OnProgress } from './providers/types.ts';
import { SampleStore } from './samples.ts';
import { SettingsStore } from './settings.ts';
import { runStory } from './story.ts';
import { typicalUse, typicalWait, UsageLog } from './usage.ts';
import { VectorStore } from './vectors.ts';

const JSON_LIMIT = 20e6;
const ASSET_LIMIT = 100e6;

async function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new HttpError(413, `That is larger than the ${limit / 1e6} MB limit.`);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  if (req.headers['content-type'] !== 'application/json') throw new HttpError(415, 'Expected JSON.');
  try {
    return JSON.parse((await readBody(req, JSON_LIMIT)).toString('utf8'));
  } catch (error) {
    throw error instanceof HttpError ? error : new HttpError(400, 'That is not valid JSON.');
  }
}

const takeSchema = z.object({ from: z.string().max(100), files: z.array(z.string().max(100)).max(200) });

/** Only the studio's own page may use the API, not other sites open in the same browser. */
function assertOwnPage(req: IncomingMessage): void {
  const host = req.headers.host ?? '';
  const { origin } = req.headers;
  const site = req.headers['sec-fetch-site'];
  const local = /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host);
  const sameOrigin = origin === undefined ? req.method === 'GET' : origin === `http://${host}`;
  if (!local || !sameOrigin || (site !== undefined && site !== 'same-origin' && site !== 'none')) {
    throw new HttpError(403, 'Only the studio page can use this.');
  }
}

/** How the page asks to be told how an answer is coming along: a line of JSON now and then, and the answer as the last one. */
const LIVE = 'application/x-ndjson';
/** More often than this nobody could read. */
const TELL_EVERY_MS = 400;

function liveTo(req: IncomingMessage, res: ServerResponse): OnProgress | undefined {
  if (req.headers.accept !== LIVE) return undefined;
  let last = 0;
  let doing = '';
  return (progress) => {
    const now = `${progress.thinking}/${progress.again}`;
    if (res.destroyed || (now === doing && Date.now() - last < TELL_EVERY_MS)) return;
    if (!res.headersSent) {
      res.setHeader('content-type', LIVE);
      res.setHeader('cache-control', 'no-store');
    }
    last = Date.now();
    doing = now;
    res.write(`${JSON.stringify({ progress })}\n`);
  };
}

export function createApi(root: string, { settingsFolder = join(homedir(), '.cartoon-studio'), providers = defaultProviders() } = {}) {
  const projects = new ProjectStore(join(root, 'projects'));
  const library = new ProjectStore(join(root, 'library'));
  /** Library items have the same addresses as cartoons, and only live in another folder. */
  const storeOf = (id: string) => (isItemId(id) ? library : projects);
  const settings = new SettingsStore(settingsFolder, providers);
  const usage = new UsageLog(settingsFolder);
  const ai = new Ai(settings, storeOf, usage);
  const samples = new SampleStore(settingsFolder, ai, settings);
  const vectors = new VectorStore(join(root, 'library', 'meaning.json'), library, ai, settings);

  /** The studio's record, along with what cartoons noted themselves before there was one. */
  async function listUsage(projectId: string | null): Promise<UsageEntry[]> {
    const cartoons = await projects.earlierSpending();
    const names = new Map(cartoons.map((p) => [p.id, p.name]));
    const earlier = cartoons.flatMap(({ id, name, spending }) =>
      spending.filter((s) => s.model !== 'demo').map((s): UsageEntry => ({ ...s, project: { id, name } })));
    const noted = (await usage.read()).map((e) => (e.project ? { ...e, project: { id: e.project.id, name: names.get(e.project.id) ?? e.project.name } } : e));
    return [...earlier, ...noted].filter((e) => projectId === null || e.project?.id === projectId);
  }

  async function handleAi(req: IncomingMessage, [area, id, action]: string[], query: URLSearchParams, signal: AbortSignal, onProgress?: OnProgress): Promise<unknown> {
    switch (`${req.method} ${[area, id && ':id', action].filter(Boolean).join('/')}`) {
      case 'GET ':
        return settings.state();
      case 'POST connections':
        return settings.saveConnection(await readJson(req));
      case 'PUT connections/:id': {
        const saved = await settings.saveConnection(await readJson(req), id);
        ai.forget(id);
        return saved;
      }
      case 'DELETE connections/:id':
        ai.forget(id);
        return settings.removeConnection(id);
      case 'POST connections/:id/test':
        return ai.test(id, signal);
      case 'GET connections/:id/models': {
        const kind = query.get('kind');
        if (kind !== 'text' && kind !== 'speech' && kind !== 'image') throw new HttpError(400, 'Ask for text, speech or image models.');
        return ai.listModels(id, kind);
      }
      case 'GET connections/:id/free':
        return ai.freeLeft(id, query.has('fresh'));
      case 'POST connections/:id/send-anyway':
        return ai.sendAnyway(id);
      case 'PUT last-writer':
        return settings.rememberWriter(await readJson(req));
      case 'PUT matcher':
        return vectors.choose(await readJson(req), signal);
      case 'POST match':
        return vectors.match(await readJson(req), signal);
      case 'GET usage':
        return listUsage(query.get('project'));
      case 'GET typical':
        return typicalUse(await listUsage(null));
      case 'GET waits':
        return typicalWait(await usage.read());
      case 'POST story': {
        const id = query.get('project');
        // Throwaway cartoons are not on disk. They may use AI too, but have no name to note.
        const project = id === null ? undefined : await storeOf(id).load(id).then(({ name }) => ({ id, name }), () => undefined);
        return runStory(ai, await readJson(req), project, signal, onProgress);
      }
      case 'POST lipsync':
        return lipSync(rhubarbPath(root), await readJson(req), signal);
      case 'GET samples':
        return samples.list();
      case 'POST sample':
        return samples.get(await readJson(req), signal);
      case 'POST try':
        return ai.run(await readJson(req), signal);
      default:
        throw new HttpError(404, 'No such address.');
    }
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<unknown> {
    assertOwnPage(req);
    const url = new URL(req.url ?? '/', 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    // Leaving or pressing Cancel in the page also stops the request to the AI service.
    const gone = new AbortController();
    res.on('close', () => { if (!res.writableEnded) gone.abort(); });
    if (parts[0] === 'ai') return handleAi(req, parts.slice(1), url.searchParams, gone.signal, liveTo(req, res));
    const [area, id, sub, file] = parts;
    const route = `${req.method} ${area}${parts.length > 1 ? '/:id' : ''}${sub ? `/${sub}` : ''}${file ? '/:file' : ''}`;
    switch (parts.length > 4 ? '' : route) {
      case 'GET projects':
        return projects.list();
      case 'GET library':
        return library.listItems();
      case 'POST projects': {
        const made = await readJson(req);
        return storeOf(String((made as { id?: unknown } | null)?.id)).create(made);
      }
      case 'GET projects/:id':
        return storeOf(id).load(id);
      case 'PUT projects/:id':
        return storeOf(id).save(id, await readJson(req));
      case 'DELETE projects/:id':
        return storeOf(id).remove(id);
      case 'POST projects/:id/restore':
        return storeOf(id).restore(id);
      case 'POST projects/:id/duplicate':
        return storeOf(id).duplicate(id);
      case 'POST projects/:id/take': {
        const asked = takeSchema.safeParse(await readJson(req));
        if (!asked.success) throw new HttpError(400, 'Say which files to copy, and from where.');
        return storeOf(id).takeAssets(id, storeOf(asked.data.from), asked.data.from, asked.data.files);
      }
      case 'POST projects/:id/ai':
        return ai.run(await readJson(req), gone.signal, id);
      case 'POST projects/:id/assets':
        return storeOf(id).addAsset(id, req.headers['content-type'] ?? '', await readBody(req, ASSET_LIMIT));
      case 'GET projects/:id/assets/:file': {
        const { path, type, size } = await storeOf(id).asset(id, file);
        // Asset names are never reused, so the browser can keep them.
        res.writeHead(200, {
          'content-type': type, 'content-length': size,
          'cache-control': 'private, max-age=31536000, immutable', 'x-content-type-options': 'nosniff',
        });
        await pipeline(createReadStream(path), res);
        return undefined;
      }
      case 'POST save-export': {
        if (req.headers['content-type'] !== 'video/mp4') throw new HttpError(415, 'Expected an MP4.');
        const folder = join(root, 'exports');
        await mkdir(folder, { recursive: true });
        const label = (url.searchParams.get('name') ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
        const name = `${label || 'cartoon'}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.mp4`;
        await pipeline(req, createWriteStream(join(folder, name)));
        return { path: `exports/${name}` };
      }
      default:
        throw new HttpError(404, 'No such address.');
    }
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      const result = await handle(req, res);
      if (result === undefined) return;
      if (res.headersSent) {
        res.end(JSON.stringify({ done: result }));
        return;
      }
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(result));
    } catch (error) {
      if (res.destroyed) return;
      if (!(error instanceof HttpError)) console.error('[studio]', error);
      const live = res.headersSent && res.getHeader('content-type') === LIVE;
      if (res.headersSent && !live) {
        res.destroy();
        return;
      }
      const status = error instanceof HttpError ? error.status : 500;
      if (!live) res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify({
        error: error instanceof HttpError ? error.message : 'Something went wrong in the studio server.',
        reason: refusalOf(error), ...(error instanceof ProviderError ? { waitMs: error.waitMs, held: error.held } : {}), ...(live ? { status } : {}),
      }));
    }
  };
}
