/** The studio's local API, mounted under /api on the dev server. */
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { HttpError, ProjectStore } from './projects.ts';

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

export function createApi(root: string) {
  const projects = new ProjectStore(join(root, 'projects'));

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<unknown> {
    assertOwnPage(req);
    const url = new URL(req.url ?? '/', 'http://localhost');
    const parts = url.pathname.split('/').filter(Boolean);
    const [area, id, sub, file] = parts;
    const route = `${req.method} ${area}${parts.length > 1 ? '/:id' : ''}${sub ? `/${sub}` : ''}${file ? '/:file' : ''}`;
    switch (parts.length > 4 ? '' : route) {
      case 'GET projects':
        return projects.list();
      case 'POST projects':
        return projects.create(await readJson(req));
      case 'GET projects/:id':
        return projects.load(id);
      case 'PUT projects/:id':
        return projects.save(id, await readJson(req));
      case 'DELETE projects/:id':
        return projects.remove(id);
      case 'POST projects/:id/restore':
        return projects.restore(id);
      case 'POST projects/:id/duplicate':
        return projects.duplicate(id);
      case 'POST projects/:id/assets':
        return projects.addAsset(id, req.headers['content-type'] ?? '', await readBody(req, ASSET_LIMIT));
      case 'GET projects/:id/assets/:file': {
        const { path, type, size } = await projects.asset(id, file);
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
      res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(result));
    } catch (error) {
      if (!(error instanceof HttpError)) console.error('[studio]', error);
      if (res.headersSent) {
        res.destroy();
        return;
      }
      res.writeHead(error instanceof HttpError ? error.status : 500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: error instanceof HttpError ? error.message : 'Something went wrong in the studio server.' }));
    }
  };
}
