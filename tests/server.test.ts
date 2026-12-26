import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApi } from '../server/index';
import { starterProject } from '../src/document/templates';

let root: string;
let server: Server;
let base: string;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'studio-'));
  const api = createApi(root, { settingsFolder: join(root, 'settings') });
  server = createServer((req, res) => void api(req, res));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterEach(async () => {
  await new Promise((done) => server.close(done));
  await rm(root, { recursive: true, force: true });
});

const send = (method: string, path: string, body: unknown, headers: Record<string, string> = {}) =>
  fetch(base + path, {
    method,
    headers: { 'content-type': 'application/json', origin: base, ...headers },
    body: body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body),
  });
const project = () => starterProject({ name: 'My film', shape: 'vertical', resolution: 1080 });

describe('project storage', () => {
  it('returns exactly what was saved', async () => {
    const p = project();
    expect((await send('POST', '/projects', p)).status).toBe(200);
    expect(await (await fetch(`${base}/projects/${p.id}`)).json()).toEqual(p);
    const saved = await send('PUT', `/projects/${p.id}`, { ...p, name: 'Renamed' });
    expect(await saved.json()).toEqual({ revision: 1 });
    expect(await (await fetch(`${base}/projects/${p.id}`)).json()).toEqual({ ...p, name: 'Renamed', revision: 1 });
    expect(await (await fetch(`${base}/projects`)).json()).toMatchObject([{ id: p.id, name: 'Renamed' }]);
  });

  it('duplicates, deletes and restores a project with its files', async () => {
    const p = project();
    await send('POST', '/projects', p);
    const { file } = await (await send('POST', `/projects/${p.id}/assets`, new Uint8Array([1, 2]), { 'content-type': 'image/png' })).json();
    const { id } = await (await send('POST', `/projects/${p.id}/duplicate`, {})).json();
    expect(id).not.toBe(p.id);
    expect(await (await fetch(`${base}/projects/${id}`)).json()).toEqual({ ...p, id, name: 'My film copy' });
    expect((await fetch(`${base}/projects/${id}/assets/${file}`)).status).toBe(200);

    expect((await send('DELETE', `/projects/${p.id}`, {})).status).toBe(200);
    expect((await fetch(`${base}/projects/${p.id}`)).status).toBe(404);
    expect((await send('PUT', `/projects/${p.id}`, p)).status).toBe(404);
    expect((await (await fetch(`${base}/projects`)).json()).map((x: { id: string }) => x.id)).toEqual([id]);
    await send('POST', `/projects/${p.id}/restore`, {});
    expect(await (await fetch(`${base}/projects/${p.id}`)).json()).toEqual(p);
    expect((await fetch(`${base}/projects/${p.id}/assets/${file}`)).status).toBe(200);
    expect((await send('POST', `/projects/${p.id}/restore`, {})).status).toBe(404);
  });

  it('refuses to overwrite a newer version, even when saves race', async () => {
    const p = project();
    await send('POST', '/projects', p);
    const results = await Promise.all([1, 2, 3].map((n) => send('PUT', `/projects/${p.id}`, { ...p, name: `v${n}` })));
    expect(results.map((r) => r.status).sort()).toEqual([200, 409, 409]);
  });

  it('saves while the same project is being read', async () => {
    const p = project();
    await send('POST', '/projects', p);
    let reading = true;
    const readers = Array.from({ length: 6 }, async () => { while (reading) await (await fetch(`${base}/projects/${p.id}`)).text(); });
    const answers: number[] = [];
    try {
      for (let revision = 0; revision < 40; revision += 1) answers.push((await send('PUT', `/projects/${p.id}`, { ...p, revision })).status);
    } finally {
      reading = false;
    }
    await Promise.all(readers);
    expect(answers.filter((status) => status !== 200)).toEqual([]);
    // Under a second as a rule, but far longer on a busy computer.
  }, 60_000);

  it('keeps a backup and leaves no temporary files', async () => {
    const p = project();
    await send('POST', '/projects', p);
    await send('PUT', `/projects/${p.id}`, p);
    expect((await readdir(join(root, 'projects', p.id))).sort()).toEqual(['backups', 'project.json']);
    expect(await readdir(join(root, 'projects', p.id, 'backups'))).toHaveLength(1);
  });

  it('upgrades an older cartoon when it is opened, and sets the original aside before the first save', async () => {
    const folder = join(root, 'projects', 'old-one');
    await mkdir(folder, { recursive: true });
    const { elements: _, ...rest } = project();
    const original = JSON.stringify({
      ...rest, id: 'old-one', version: 1, characters: [],
      scenes: [{ id: 's', title: 'One', background: { kind: 'builtin', name: 'room' }, cast: [], clips: [], duration: 3, transition: 'cut' }],
    });
    await writeFile(join(folder, 'project.json'), original);
    expect(await (await fetch(`${base}/projects`)).json()).toHaveLength(1);
    const p = await (await fetch(`${base}/projects/old-one`)).json();
    expect(p).toMatchObject({ version: 2, elements: [{ kind: 'place', base: { name: 'room' } }] });
    // Looking is not enough to change the file.
    expect(await readdir(folder)).toEqual(['project.json']);
    expect((await send('PUT', '/projects/old-one', { ...p, name: 'New' })).status).toBe(200);
    expect((await send('PUT', '/projects/old-one', { ...p, revision: p.revision + 1, name: 'Newer' })).status).toBe(200);
    expect(await readFile(join(folder, 'project.v1.json'), 'utf8')).toBe(original);
    expect(JSON.parse(await readFile(join(folder, 'project.json'), 'utf8'))).toMatchObject({ version: 2, name: 'Newer' });
  });

  it('rejects invalid projects, and a damaged one does not hide the rest', async () => {
    const p = project();
    expect((await send('POST', '/projects', { ...p, shape: 'round' })).status).toBe(400);
    await send('POST', '/projects', p);
    const other = project();
    await send('POST', '/projects', other);
    await writeFile(join(root, 'projects', p.id, 'project.json'), '{oops');
    expect((await fetch(`${base}/projects/${p.id}`)).status).toBe(500);
    expect(await (await fetch(`${base}/projects`)).json()).toHaveLength(1);
  });

  it('stores and serves assets, and only known types', async () => {
    const p = project();
    await send('POST', '/projects', p);
    const bytes = new Uint8Array([1, 2, 3, 4]);
    const { file } = await (await send('POST', `/projects/${p.id}/assets`, bytes, { 'content-type': 'image/png' })).json();
    const got = await fetch(`${base}/projects/${p.id}/assets/${file}`);
    expect(got.headers.get('content-type')).toBe('image/png');
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);
    expect((await send('POST', `/projects/${p.id}/assets`, bytes, { 'content-type': 'text/html' })).status).toBe(415);
  });

  it('cannot be steered outside the projects folder', async () => {
    await writeFile(join(root, 'project.json'), JSON.stringify(project()));
    for (const path of ['/projects/%2e%2e', '/projects/..%2f..', '/projects/a/assets/..%2fproject.json', '/projects/..%5c']) {
      expect([400, 404]).toContain((await fetch(base + path)).status);
    }
  });

  it('only answers the studio page', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await send('POST', '/projects', project(), { origin: 'https://evil.example' })).status).toBe(403);
    expect((await fetch(`${base}/projects`, { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    expect((await fetch(`${base}/projects`, { method: 'POST', body: '{}' })).status).toBe(403);
    quiet.mockRestore();
  });
});
