import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { Ai } from '../server/ai';
import { createApi } from '../server/index';
import { ProjectStore } from '../server/projects';
import { demo, sampleOf } from '../server/providers/demo';
import { googleAiStudio } from '../server/providers/google';
import { openAiCompatible } from '../server/providers/openaiCompatible';
import { openRouter } from '../server/providers/openrouter';
import { SettingsStore } from '../server/settings';
import { UsageLog } from '../server/usage';
import { AI_JOBS, projectSchema } from '../src/document/schema';
import { changedPart, newPart } from '../src/document/parts';
import { starterProject } from '../src/document/templates';
import { itemFrom } from '../src/library/bring';
import { MANY, together } from '../src/library/items';

const KEY = 'sk-secret-1234567890';

interface Seen { method: string; path: string; auth?: string; googleKey?: string; body: any }
type Reply = { status?: number; headers?: Record<string, string>; body: unknown };

let root: string;
let settingsFolder: string;
let studio: Server;
let service: Server;
let base: string;
let serviceUrl: string;
let seen: Seen[];
/** What the stand-in AI service answers. Undefined leaves the request hanging. */
let answer: (request: Seen) => Reply | undefined;
let hungUp: Promise<void>;

const listen = (handler: (req: IncomingMessage, res: ServerResponse) => void) =>
  new Promise<Server>((done) => { const s = createServer(handler); s.listen(0, '127.0.0.1', () => done(s)); });
const addressOf = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'studio-ai-'));
  settingsFolder = join(root, 'settings');
  seen = [];
  let onHangUp: () => void;
  hungUp = new Promise((done) => { onHangUp = done; });
  service = await listen(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const text = Buffer.concat(chunks).toString();
    const request = { method: req.method!, path: req.url!, auth: req.headers.authorization, googleKey: req.headers['x-goog-api-key'] as string | undefined, body: text ? JSON.parse(text) : undefined };
    seen.push(request);
    res.on('close', () => { if (!res.writableEnded) onHangUp(); });
    const reply = answer(request);
    if (!reply) return;
    const raw = Buffer.isBuffer(reply.body);
    res.writeHead(reply.status ?? 200, { 'content-type': raw ? 'audio/mpeg' : 'application/json', ...reply.headers });
    res.end(raw || typeof reply.body === 'string' ? reply.body : JSON.stringify(reply.body));
  });
  serviceUrl = addressOf(service);
  const api = createApi(root, { settingsFolder, providers: [openRouter(serviceUrl), googleAiStudio(serviceUrl), openAiCompatible, demo] });
  studio = await listen((req, res) => void api(req, res));
  base = addressOf(studio);
});
afterEach(async () => {
  for (const s of [studio, service]) {
    s.closeAllConnections();
    await new Promise((done) => s.close(done));
  }
  await rm(root, { recursive: true, force: true });
});

async function send(method: string, path: string, body?: unknown, signal?: AbortSignal) {
  const response = await fetch(base + path, {
    method, signal, headers: { 'content-type': 'application/json', origin: base }, body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await response.text();
  // Whatever happens, no answer to the page may hold a key.
  expect(text).not.toContain(KEY);
  return { status: response.status, body: JSON.parse(text) };
}
const connect = async (provider = 'openrouter', config: Record<string, string> = { apiKey: KEY }) =>
  (await send('POST', '/ai/connections', { provider, label: 'Mine', config })).body.id as string;
const compatible = (config = {}) => connect('openai-compatible', { baseUrl: `${serviceUrl}/v1`, apiKey: KEY, ...config });

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const MP3 = Buffer.from([0x49, 0x44, 0x33, 4, 0, 0, 1, 2, 3]);
const chat = (content: unknown, cost?: number) => ({
  body: { choices: [{ message: { content: typeof content === 'string' ? content : JSON.stringify(content) } }], usage: { cost } },
});
/** Empty model lists unless a test says otherwise. */
const withModels = (rest: (r: Seen) => Reply | undefined, lists: Record<string, unknown[]> = {}) => (r: Seen) =>
  (r.method === 'GET' && !r.path.startsWith('/generation') ? { body: { data: lists[r.path] ?? [] } } : rest(r));

describe('hearing a voice', () => {
  const hear = (choice: object, language = 'en') => send('POST', '/ai/sample', { choice, language });
  const spoken = () => seen.filter((r) => r.path.endsWith('/audio/speech')).length;

  it('asks once for each voice and language, and then has it on this computer', async () => {
    answer = withModels(() => ({ body: MP3 }));
    const choice = { connection: await compatible(), model: 'speaker', voice: 'nova' };
    expect((await send('GET', '/ai/samples')).body).toEqual([]);
    const [first, second] = await Promise.all([hear(choice), hear(choice)]);
    expect([first.status, second.body.data, spoken()]).toEqual([200, first.body.data, 1]);
    expect((await hear(choice)).body).toMatchObject({ usd: 0, data: MP3.toString('base64') });
    expect(spoken()).toBe(1);
    await hear(choice, 'si');
    await hear({ ...choice, voice: 'echo' });
    expect(spoken()).toBe(3);
    expect(seen.filter((r) => r.path.endsWith('/audio/speech'))[1].body.input).toMatch(/[\u0D80-\u0DFF]/);
    const { body } = await send('GET', '/ai/samples');
    expect(body).toHaveLength(3);
    expect(body).toContainEqual({ source: choice.connection, model: 'speaker', voice: 'nova', language: 'en' });
  });

  it('keeps nothing when it failed, so that it can be tried again', async () => {
    answer = withModels(() => ({ status: 400, body: { error: { message: 'No such voice' } } }));
    const choice = { connection: await compatible(), model: 'speaker', voice: 'nobody' };
    expect((await hear(choice)).body.error).toMatch(/No such voice/);
    answer = withModels(() => ({ body: MP3 }));
    expect((await hear(choice)).status).toBe(200);
    expect((await send('POST', '/ai/sample', { choice, language: '../x' })).status).toBe(400);
    expect((await hear({ ...choice, connection: 'gone' })).status).toBe(400);
  });
});

describe('searching the library by meaning', () => {
  /** Fills the library without going through the page, which would take a request for each. */
  const fill = async (things: [name: string, about: string][]) => {
    const p = starterProject({ name: 'Film', shape: 'vertical', resolution: 1080 });
    for (const [i, [name, about]] of things.entries()) {
      const item = itemFrom({ ...p, elements: [...p.elements, { id: 'x', kind: 'thing', name, about, height: 0.5, ratio: 1 }] }, 'x')!;
      const id = `n${i}-item`;
      await mkdir(join(root, 'library', id), { recursive: true });
      await writeFile(join(root, 'library', id, 'project.json'), JSON.stringify({ ...item, id }));
    }
  };
  const many = () => fill([['Bus', 'A red double-decker'], ['Apple', 'A green fruit'], ...Array.from({ length: MANY - 2 }, (_, i): [string, string] => [`Rock ${i}`, 'A grey stone'])]);
  const choose = (choice: object | null) => send('PUT', '/ai/matcher', { choice });
  const match = async (words: string) => (await send('POST', '/ai/match', { words })).body.ids as string[] | null;
  const DEMO = { connection: 'demo', model: 'demo' };

  it('finds what shares no word, and only once it is turned on', async () => {
    await many();
    expect(await match('some vehicle')).toBeNull();
    expect((await choose(DEMO)).status).toBe(200);
    expect((await send('GET', '/ai')).body.matcher).toEqual(DEMO);
    const ids = (await match('some vehicle'))!;
    expect(ids).toHaveLength(MANY);
    expect(ids[0]).toBe('n0-item');
    expect((await match('bread and cake'))![0]).toBe('n1-item');
    await choose(null);
    expect(await match('some vehicle')).toBeNull();
    // The file beside the items is not taken for one.
    expect((await send('GET', '/library')).body).toHaveLength(MANY);
  }, 30_000);

  it('leaves a small library to words', async () => {
    await fill([['Bus', 'Red']]);
    await choose(DEMO);
    expect(await match('vehicle')).toBeNull();
  });

  it('asks about each item once, and again only when it says something else', async () => {
    await fill([['Bus', 'Red'], ['Apple', 'Green']]);
    answer = withModels((r) => ({ body: { data: r.body.input.map((_: string, index: number) => ({ index, embedding: [index + 1, 1] })).reverse(), usage: { prompt_tokens: 9 } } }));
    const choice = { connection: await compatible(), model: 'near' };
    const read = () => seen.filter((r) => r.path === '/v1/embeddings').map((r) => r.body.input);
    await choose(choice);
    expect(read()).toHaveLength(1);
    expect([...read()[0]].sort()).toEqual(['Apple. Green', 'Bus. Red']);
    await choose(choice);
    expect(read()).toHaveLength(1);
    const item = (await send('GET', '/projects/n0-item')).body;
    await send('PUT', '/projects/n0-item', { ...item, elements: item.elements.map((e: any) => (e.name === 'Bus' ? { ...e, about: 'Blue' } : e)) });
    await choose(choice);
    expect(read()[1]).toEqual(['Bus. Blue']);
    // Another model has numbers of its own.
    await choose({ ...choice, model: 'other' });
    expect(read()[2]).toHaveLength(2);
    expect((await send('GET', '/ai/usage')).body).toHaveLength(3);
    expect((await send('GET', '/ai/usage')).body[0]).toMatchObject({ job: 'library', model: 'near', used: { input: 9 } });
    await send('DELETE', `/ai/connections/${choice.connection}`);
    expect((await send('GET', '/ai')).body.matcher).toBeUndefined();
  });

  it('stays off when the service does not give something usable for every item', async () => {
    await fill([['Bus', 'Red'], ['Apple', 'Green']]);
    const choice = { connection: await compatible(), model: 'near' };
    for (const data of [undefined, [], [{ index: 0, embedding: [1, 2] }], [{ embedding: [1, 2] }, { embedding: [1] }], [{ embedding: ['a'] }, { embedding: [2] }]]) {
      answer = withModels(() => ({ body: { data } }));
      const { status, body } = await choose(choice);
      expect(status).toBe(502);
      expect(body.error).toMatch(/cannot be used for searching/);
    }
    expect((await send('GET', '/ai')).body.matcher).toBeUndefined();
  });

  it('tells Google what each text is for', async () => {
    await fill([['Bus', 'Red']]);
    answer = withModels((r) => ({ body: { embeddings: r.body.requests.map(() => ({ values: [3, 4] })), usageMetadata: { promptTokenCount: 5 } } }));
    const connection = await connect('google');
    await choose({ connection, model: 'gemini-embedding-2' });
    await choose({ connection, model: 'gemini-embedding-001' });
    const [newer, older] = seen.filter((r) => r.method === 'POST');
    expect(newer.path).toBe('/models/gemini-embedding-2:batchEmbedContents');
    expect(newer.googleKey).toBe(KEY);
    expect(newer.body.requests).toEqual([{ model: 'models/gemini-embedding-2', content: { parts: [{ text: 'title: Bus | text: Red' }] } }]);
    expect(older.body.requests).toEqual([{ model: 'models/gemini-embedding-001', content: { parts: [{ text: 'Bus. Red' }] }, taskType: 'RETRIEVAL_DOCUMENT' }]);
  });

  it('puts what both words and meaning find first', () => {
    expect(together([['a', 'b'], ['c', 'b', 'a']])).toEqual(['a', 'b', 'c']);
    expect(together([[], ['c', 'b']])).toEqual(['c', 'b']);
  });
});

describe('AI settings', () => {
  it('starts with the free demo for every job and saves nothing until asked', async () => {
    const { body } = await send('GET', '/ai');
    expect(body.connections).toMatchObject([{ id: 'demo', builtIn: true }]);
    expect(Object.values(body.jobs)).toHaveLength(5);
    expect(new Set(Object.values<any>(body.jobs).map((j) => j.connection))).toEqual(new Set(['demo']));
    expect(await readdir(root)).toEqual([]);
  });

  it('keeps the key on the server, outside the project folder', async () => {
    const id = await connect();
    const { body } = await send('GET', '/ai');
    expect(body.connections[0]).toEqual({ id, provider: 'openrouter', label: 'Mine', builtIn: false, config: {}, secrets: { apiKey: true } });
    expect(await readFile(join(settingsFolder, 'settings.json'), 'utf8')).toContain(KEY);
    expect(await readdir(settingsFolder)).toEqual(['settings.json']);
  });

  it('keeps the key when renaming, but not when the address changes', async () => {
    answer = () => ({ body: { data: [] } });
    const id = await compatible();
    const edit = (baseUrl: string) => send('PUT', `/ai/connections/${id}`, { provider: 'openai-compatible', label: 'New', config: { baseUrl } });
    expect((await edit(`${serviceUrl}/v1/`)).body).toMatchObject({ label: 'New', secrets: { apiKey: true } });
    await send('POST', `/ai/connections/${id}/test`);
    expect(seen[0].auth).toBe(`Bearer ${KEY}`);
    expect((await edit(`${serviceUrl}/other`)).body.secrets).toEqual({ apiKey: false });
    await send('POST', `/ai/connections/${id}/test`);
    expect(seen[1].auth).toBeUndefined();
  });

  it('explains connections that cannot work', async () => {
    const add = (provider: string, config: object, label = 'x') => send('POST', '/ai/connections', { provider, label, config });
    expect((await add('openrouter', {})).body.error).toMatch(/API key is missing/);
    expect((await add('openrouter', { apiKey: KEY }, ' ')).body.error).toMatch(/name/);
    expect((await add('openai-compatible', { baseUrl: 'ftp://x' })).body.error).toMatch(/web address/);
    expect((await add('openai-compatible', { baseUrl: 'http://ai.example.com/v1', apiKey: KEY })).body.error).toMatch(/not secure/);
    expect((await add('openai-compatible', { baseUrl: 'http://192.168.1.5:1234/v1', apiKey: KEY })).status).toBe(200);
    expect((await add('nobody', {})).status).toBe(400);
  });

  it('remembers only the last writer, and forgets it with its connection', async () => {
    const id = await connect();
    const writer = { connection: id, model: 'm' };
    expect((await send('PUT', '/ai/last-writer', writer)).status).toBe(200);
    const { body } = await send('GET', '/ai');
    expect(body.lastWriter).toEqual(writer);
    expect(body.jobs.writer).toEqual({ connection: 'demo', model: 'demo' });
    expect((await send('PUT', '/ai/last-writer', { connection: 'gone', model: 'm' })).status).toBe(404);
    expect((await send('PUT', '/ai/last-writer', { model: 'm' })).status).toBe(400);
    expect((await send('PUT', '/ai/jobs/voice', writer)).status).toBe(404);
    await send('DELETE', `/ai/connections/${id}`);
    expect((await send('GET', '/ai')).body.lastWriter).toBeUndefined();
  });

  it('still tells cartoons from before which models they shared', async () => {
    const id = await connect();
    const file = join(settingsFolder, 'settings.json');
    const saved = JSON.parse(await readFile(file, 'utf8'));
    await writeFile(file, JSON.stringify({ ...saved, jobs: { voice: { connection: id, model: 'm', voice: 'v' } } }));
    const { jobs } = (await send('GET', '/ai')).body;
    expect(jobs.voice).toEqual({ connection: id, model: 'm', voice: 'v' });
    expect(jobs.director).toEqual({ connection: 'demo', model: 'demo' });
  });

  it('never overwrites a damaged settings file', async () => {
    await connect();
    await writeFile(join(settingsFolder, 'settings.json'), '{oops');
    expect((await send('GET', '/ai')).status).toBe(500);
    expect((await send('POST', '/ai/connections', { provider: 'openrouter', label: 'x', config: { apiKey: 'k' } })).status).toBe(500);
    expect(await readFile(join(settingsFolder, 'settings.json'), 'utf8')).toBe('{oops');
  });

  it('is closed to other sites', async () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect((await fetch(`${base}/ai`, { headers: { origin: 'https://evil.example' } })).status).toBe(403);
    quiet.mockRestore();
  });
});

describe('OpenRouter', () => {
  const run = async (job: string, extra = {}, id?: string) =>
    send('POST', '/ai/try', { job, choice: { connection: id ?? await connect(), model: 'm/one', ...extra } });

  it('tests the key without spending', async () => {
    const id = await connect();
    answer = () => ({ body: { data: { limit_remaining: 4.5 } } });
    expect((await send('POST', `/ai/connections/${id}/test`)).body.message).toMatch(/\$4\.50/);
    expect(seen).toMatchObject([{ method: 'GET', path: '/key', auth: `Bearer ${KEY}` }]);
    answer = () => ({ status: 401, body: { error: { message: `Bad key ${KEY}`, code: 401 } } });
    const refused = await send('POST', `/ai/connections/${id}/test`);
    expect(refused).toMatchObject({ status: 502, body: { error: expect.stringMatching(/did not accept the key/) } });
  });

  it('describes models by what they can do', async () => {
    const id = await connect();
    answer = withModels(() => undefined, {
      '/models': [
        { id: 'a', name: 'A', architecture: { output_modalities: ['text'] }, pricing: { prompt: '0.000002', completion: '0.00001' }, supported_parameters: ['structured_outputs', 'tools'] },
        { id: 'b', name: 'B', architecture: { output_modalities: ['text'] }, pricing: { prompt: '0', completion: '0' }, supported_parameters: [] },
        { id: 'c', name: 'C', architecture: { output_modalities: ['image', 'text'] }, pricing: {} },
      ],
      '/audio/speech/models': [{ id: 's', name: 'S', output_modalities: [{ supported_parameters: { voice: { values: ['amy'] }, response_format: { values: ['pcm'] }, timestamp_granularities: { values: ['word'] } } }] }],
      '/images/models': [{ id: 'i', name: 'I', supported_parameters: { aspect_ratio: {}, input_references: { max: 3 } } }, { id: 'tool', name: 'T', supported_parameters: {} }],
    });
    const models = async (kind: string) => (await send('GET', `/ai/connections/${id}/models?kind=${kind}`)).body;
    expect(await models('text')).toEqual([
      { id: 'a', name: 'A', free: false, structured: true, search: true, price: '$2 in, $10 out per million tokens', rates: { input: 0.000002, output: 0.00001 } },
      { id: 'b', name: 'B', free: true, structured: false, search: false, price: 'Free', rates: { input: 0, output: 0 } },
    ]);
    expect(await models('speech')).toMatchObject([{ id: 's', voices: [{ id: 'amy' }], formats: ['pcm'], wordTimes: true }]);
    // What the lists do not say stays out, apart from see-through pictures, which this one does settle.
    expect(await models('image')).toEqual([{ id: 'i', name: 'I', references: 3, transparent: false }]);
    const asked = seen.length;
    await models('text');
    expect(seen).toHaveLength(asked);
  });

  it('adds prices, scores and limits, and leaves out models that cannot be used', async () => {
    const id = await connect();
    const arena = (category: string, elo: number) => ({ arena: 'models', category, elo });
    const text = (more: object) => ({ name: 'N', architecture: { output_modalities: ['text'] }, supported_parameters: ['structured_outputs'], ...more });
    answer = (r) => {
      if (r.path === '/images/models/pic/endpoints') {
        return { body: { endpoints: [{ pricing: [{ billable: 'input_image', unit: 'image', cost_usd: 9 }, { billable: 'output_image', unit: 'image', cost_usd: 0.04 }] }] } };
      }
      if (r.path === '/images/models/tokens/endpoints') return { body: { endpoints: [{ pricing: [{ billable: 'output_image', unit: 'token', cost_usd: 0.00003 }] }] } };
      const lists: Record<string, unknown[]> = {
        '/models': [
          text({ id: 'smart', context_length: 200_000, expiration_date: '2027-05-01', pricing: { prompt: '-1', completion: '-1' }, endpoints: ['/api/v1/chat/completions'],
            benchmarks: { artificial_analysis: { intelligence_index: 60 }, design_arena: [arena('svg', 1300.4)] } }),
          text({ id: 'smart:batch', endpoints: ['/api/v1/batches'] }),
        ],
        '/audio/speech/models': [{ id: 'talk', name: 'T', output_modalities: [{ supported_parameters: {}, languages: ['en', 'si'] }] }, { id: 'odd', name: 'O', output_modalities: [{ supported_parameters: {} }] }],
        '/models?output_modalities=speech': [
          { id: 'talk', pricing: { prompt: '0.00008', completion: '0' }, benchmarks: { design_arena: [arena('audiorealism', 1100), arena('text-to-speech', 1200)] } },
          { id: 'odd', pricing: { prompt: '0.1', completion: '0.2' } },
        ],
        '/images/models': ['pic', 'tokens'].map((m) => ({ id: m, name: m, supported_parameters: { aspect_ratio: { values: ['9:16'] }, background: { values: ['auto', 'transparent'] } } })),
        '/models?output_modalities=image': ['pic', 'tokens'].map((m) => ({ id: m, benchmarks: { design_arena: [arena('image', 1250)] } })),
      };
      return { body: { data: lists[r.path] ?? [] } };
    };
    const models = async (kind: string) => (await send('GET', `/ai/connections/${id}/models?kind=${kind}`)).body;
    const [smart, ...others] = await models('text');
    expect(others).toEqual([]);
    expect(smart).toMatchObject({ context: 200_000, ends: '2027-05-01', scores: { thinking: 60, svg: 1300 } });
    expect(smart.rates).toEqual({});
    const [talk, odd] = await models('speech');
    expect(talk).toMatchObject({ languages: ['en', 'si'], rates: { character: 0.00008 }, scores: { voice: 1150 } });
    expect([odd.rates, odd.languages, odd.scores]).toEqual([undefined, undefined, undefined]);
    const [pic, tokens] = await models('image');
    expect(pic).toMatchObject({ transparent: true, shapes: ['9:16'], rates: { picture: 0.04 }, scores: { picture: 1250 } });
    expect(tokens.rates).toBeUndefined();
  });

  it('asks for text held to a schema and reports the cost', async () => {
    answer = withModels(() => chat({ line: 'Beep!' }, 0.0012));
    expect((await run('writer')).body).toEqual({ kind: 'text', text: 'Beep!', usd: 0.0012 });
    expect(seen.at(-1)!.body).toMatchObject({
      model: 'm/one', provider: { require_parameters: true }, response_format: { type: 'json_schema', json_schema: { strict: true } },
    });
  });

  it('keeps word times from speech and looks up its cost', async () => {
    const words = [{ text: 'Hi', start: 0, end: 0.3 }];
    answer = withModels((r) => (r.path.startsWith('/generation')
      ? { body: { data: { total_cost: 0.004 } } }
      : { headers: { 'x-generation-id': 'gen-1' }, body: { audio: MP3.toString('base64'), media_type: 'audio/mpeg', words } }), {
      '/audio/speech/models': [{ id: 'm/one', name: 'S', output_modalities: [{ supported_parameters: { response_format: { values: ['mp3'] }, timestamp_granularities: { values: ['word'] } } }] }],
    });
    expect((await run('voice', { voice: 'amy' })).body).toEqual({ kind: 'speech', type: 'audio/mpeg', data: MP3.toString('base64'), words, usd: 0.004 });
    expect(seen.find((r) => r.method === 'POST')!.body).toMatchObject({ voice: 'amy', response_format: 'mp3', timestamp_granularities: ['word'] });
    expect(seen.at(-1)!.path).toBe('/generation?id=gen-1');
  });

  it('takes a drawing only as shapes that cannot act or fetch anything', async () => {
    const good = { id: 'ball', type: 'circle', d: null, numbers: [5, 5, 4], fill: 'red', stroke: null, strokeWidth: null };
    const reply = (shape: object) => ({ colors: [{ name: 'red', hex: '#ff0000' }], shapes: [{ ...good, ...shape }] });
    const replies = [reply({ fill: 'url(https://example.com/a)' }), reply({})];
    answer = withModels(() => chat(replies.shift(), 0.01));
    const { body } = await run('drawer');
    expect(body).toEqual({
      kind: 'drawing', usd: 0.02,
      drawing: { view: { x: 1, y: 1, width: 8, height: 8 }, colors: { red: '#ff0000' }, shapes: [{ id: 'ball', type: 'circle', cx: 5, cy: 5, r: 4, fill: 'red', stroke: null, strokeWidth: 0 }] },
    });
    // The second try is told what was wrong with the first.
    expect(JSON.stringify(seen.at(-1)!.body)).toContain('must be the name of a colour');
    for (const bad of [{ type: 'image' }, { type: 'path', d: 'M0 0<script>' }, { numbers: [5, 5, 1e9] }, { numbers: [] }]) {
      answer = withModels(() => chat(reply(bad)));
      expect((await run('drawer')).status, JSON.stringify(bad)).toBe(502);
    }
  });

  it('does not pay for a drawing it could not keep', async () => {
    const project = starterProject({ name: 'Film', shape: 'vertical', resolution: 1080 });
    await send('POST', '/projects', project);
    expect((await send('POST', `/projects/${project.id}/ai`, { job: 'drawer', choice: { connection: await connect(), model: 'm' }, input: 'A car' })).status).toBe(400);
    expect(seen).toEqual([]);
  });

  it('asks for see-through things only from models that can make them', async () => {
    const can = (values: string[]) => [{ id: 'm/one', name: 'I', supported_parameters: { aspect_ratio: { values: ['1:1'] }, background: { values }, output_format: { values: ['png', 'webp'] } } }];
    const picture = { body: { data: [{ b64_json: PNG.toString('base64') }] } };
    answer = withModels(() => picture, { '/images/models': can(['transparent']) });
    await run('illustrator');
    expect(seen.at(-1)!.body).toMatchObject({ background: 'transparent', output_format: 'png', aspect_ratio: '1:1' });
    answer = withModels(() => picture, { '/images/models': can(['opaque']) });
    await run('illustrator');
    expect(seen.at(-1)!.body).not.toHaveProperty('background');
  });

  it('turns raw samples into a playable file', async () => {
    answer = withModels(() => ({ headers: { 'content-type': 'audio/pcm;rate=16000' }, body: Buffer.alloc(320) }));
    const { body } = await run('voice');
    const wav = Buffer.from(body.data, 'base64');
    expect(body.type).toBe('audio/wav');
    expect([wav.toString('latin1', 0, 4), wav.readUInt32LE(24), wav.length]).toEqual(['RIFF', 16000, 364]);
  });

  it('saves pictures into the project as they arrive', async () => {
    answer = withModels(() => ({ body: { data: [{ b64_json: PNG.toString('base64') }], usage: { cost: 0.04 } } }));
    const project = starterProject({ name: 'Film', shape: 'vertical', resolution: 1080 });
    await send('POST', '/projects', project);
    const { body } = await send('POST', `/projects/${project.id}/ai`, { job: 'background', choice: { connection: await connect(), model: 'm' }, input: 'A park' });
    expect(body).toMatchObject({ kind: 'image', type: 'image/png', usd: 0.04 });
    expect(body.data).toBeUndefined();
    expect(await readFile(join(root, 'projects', project.id, 'assets', body.file))).toEqual(PNG);
    expect(seen.at(-1)!.body).toEqual({ model: 'm', prompt: 'A park', aspect_ratio: '9:16' });
  });

  it('does not pay for work that has no project to go to', async () => {
    expect((await send('POST', '/projects/nowhere/ai', { job: 'background', choice: { connection: await connect(), model: 'm' } })).status).toBe(404);
    expect(seen).toEqual([]);
  });

  it('waits out a rate limit, then gives up with a clear message', async () => {
    let refusals = 1;
    answer = withModels(() => (refusals-- > 0 ? { status: 429, headers: { 'retry-after': '0' }, body: { error: { message: 'slow down' } } } : chat({ line: 'ok' })));
    expect((await run('writer')).body.text).toBe('ok');
    refusals = 99;
    seen = [];
    expect((await run('writer')).body.error).toMatch(/limiting.*slow down/);
    expect(seen.filter((r) => r.method === 'POST')).toHaveLength(3);
  });

  it('says when other requests would fail for the same reason', async () => {
    const reasonFor = async (status: number, headers = {}) => {
      answer = withModels(() => ({ status, headers, body: { error: { message: 'no' } } }));
      const { reason, waitMs } = (await run('writer')).body;
      return [reason, waitMs];
    };
    expect(await reasonFor(429, { 'retry-after': '120' })).toEqual(['limited', 120_000]);
    expect(await reasonFor(401)).toEqual(['key', undefined]);
    expect(await reasonFor(402)).toEqual(['credit', undefined]);
    for (const status of [400, 403, 404, 500]) expect(await reasonFor(status)).toEqual([undefined, undefined]);
  });

  it('does not repeat requests that may have been charged', async () => {
    answer = withModels(() => ({ status: 500, body: '<html>oops</html>' }));
    expect((await run('background')).body.error).toBe('OpenRouter is having trouble (500). Try again in a while.');
    expect(seen.filter((r) => r.method === 'POST')).toHaveLength(1);
  });

  it('reports failures hidden in a successful answer, and out of credit', async () => {
    answer = withModels(() => ({ body: { error: { code: 402, message: 'Insufficient credits' } } }));
    expect((await run('writer')).body.error).toMatch(/out of credit/);
    answer = withModels(() => ({ body: { data: [] } }));
    expect((await run('background')).body.error).toMatch(/no picture/);
  });

  it('stops the request to the service when the page cancels', async () => {
    const id = await connect();
    const stop = new AbortController();
    answer = withModels(() => { setTimeout(() => stop.abort(), 20); return undefined; });
    await expect(send('POST', '/ai/try', { job: 'writer', choice: { connection: id, model: 'm' } }, stop.signal)).rejects.toThrow();
    await hungUp;
  });
});

describe('Google AI Studio', () => {
  const connectGoogle = () => connect('google');
  const run = async (job: string, extra = {}) =>
    send('POST', '/ai/try', { job, choice: { connection: await connectGoogle(), model: 'gemini-x', ...extra } });
  const done = (...content: object[]) => ({ body: { status: 'completed', steps: [{ type: 'thought', content: [{ type: 'text', text: 'hmm' }] }, { type: 'model_output', content }] } });
  const listed = (rest: (r: Seen) => Reply | undefined) => (r: Seen) => (r.method === 'GET' ? { body: { models: [] } } : rest(r));

  it('sends the key the way Google wants and recognises a wrong one', async () => {
    const id = await connectGoogle();
    answer = () => ({ body: { models: [] } });
    expect((await send('POST', `/ai/connections/${id}/test`)).body.message).toMatch(/Connected/);
    expect(seen[0]).toMatchObject({ googleKey: KEY, auth: undefined });
    expect(seen[0].path).not.toContain(KEY);
    answer = () => ({ status: 400, body: { error: { code: 400, message: 'API key not valid. Please pass a valid API key.' } } });
    expect((await send('POST', `/ai/connections/${id}/test`)).body.error).toMatch(/did not accept the key/);
  });

  it('sorts models by what they are for, with voices from the library', async () => {
    const id = await connectGoogle();
    const names = ['gemini-helium', 'gemma-4-31b-it', 'gemini-3.8-flash-tts', 'gemini-2.5-flash-preview-tts', 'gemini-nano-banana-3', 'gemini-3-pro-image',
      'gemini-embedding-2', 'gemini-live-1', 'gemini-3.5-transcribe', 'imagen-4.0-generate', 'lyria-4', 'gemini-robotics-er-2-preview'];
    const pages: Record<string, object> = {
      '/voices?page_size=1000': { voices: [{ type: 'prompted', id: 'voice_1', display_name: 'Ogre' }, { type: 'prebuilt', id: 'Puck' }], next_page_token: 'p 2' },
      '/voices?page_size=1000&page_token=p%202': { voices: [{ type: 'prebuilt', id: 'lib-1', display_name: 'Nora', gender: 'female', language_code: 'en-GB' }] },
    };
    answer = (r) => ({ body: pages[r.path] ?? { models: names.map((n) => ({ name: `models/${n}`, displayName: n.toUpperCase() })) } });
    const models = async (kind: string) => (await send('GET', `/ai/connections/${id}/models?kind=${kind}`)).body;
    expect(await models('text')).toEqual([{ id: 'gemini-helium', name: 'GEMINI-HELIUM', structured: true, rates: { input: 0.0000015, output: 0.0000075 }, scores: { thinking: 55 }, thinksLess: 'low' }, { id: 'gemma-4-31b-it', name: 'GEMMA-4-31B-IT' }]);
    expect((await models('image')).map((m: any) => m.id)).toEqual(['gemini-nano-banana-3', 'gemini-3-pro-image']);
    const [current, older] = await models('speech');
    expect(current.voices).toHaveLength(32);
    expect(current.voices[0]).toEqual({ id: 'voice_1', name: 'Ogre', note: 'Your own voice' });
    expect(current.voices.at(-1)).toEqual({ id: 'lib-1', name: 'Nora', gender: 'female', language: 'en-GB' });
    expect(older.voices).toHaveLength(30);
  });

  it('asks for text held to a schema, and not to be stored', async () => {
    answer = listed(() => done({ type: 'text', text: '{"line":' }, { type: 'text', text: '"Beep!"}' }));
    expect((await run('writer')).body).toEqual({ kind: 'text', text: 'Beep!', usd: null });
    expect(seen.at(-1)).toMatchObject({ path: '/interactions', body: {
      model: 'gemini-x', store: false, system_instruction: expect.any(String), input: [{ type: 'user_input' }],
      response_format: { type: 'text', mime_type: 'application/json', schema: { type: 'object' } },
    } });
  });

  it('does speech and pictures', async () => {
    const wav = Buffer.from('RIFF\0\0\0\0WAVE', 'latin1').toString('base64');
    answer = listed((r) => (r.body.response_format.type === 'audio'
      ? done({ type: 'audio', mime_type: 'audio/wav', data: wav }) : done({ type: 'text', text: 'Here!' }, { type: 'image', mime_type: 'image/png', data: PNG.toString('base64') })));
    expect((await run('voice', { voice: 'Puck' })).body).toEqual({ kind: 'speech', type: 'audio/wav', data: wav, usd: null });
    expect(seen.at(-1)!.body.generation_config).toEqual({ speech_config: [{ voice: 'Puck' }] });
    expect((await run('background')).body).toMatchObject({ kind: 'image', data: PNG.toString('base64') });
    expect(seen.at(-1)!.body.response_format).toEqual({ type: 'image', aspect_ratio: '9:16' });
  });

  it('explains why nothing came back, and waits out rate limits', async () => {
    answer = listed(() => ({ body: { status: 'failed', steps: [], errors: [{ code: 'image_safety', message: 'Blocked for safety.' }] } }));
    expect((await run('background')).body.error).toBe('Google AI Studio sent no picture. It said: Blocked for safety.');
    answer = listed(() => ({ status: 400, body: [{ error: { code: 400, message: 'API key not valid.' } }] }));
    expect((await run('background')).body.error).toMatch(/did not accept the key.*API key not valid/);
    answer = listed(() => ({ body: { status: 'incomplete', steps: [{ type: 'model_output', content: [{ type: 'text', text: '{"li' }] }] } }));
    expect((await run('writer')).body.error).toMatch(/ran out of room/);
    let refusals = 1;
    answer = listed(() => (refusals-- > 0 ? { status: 429, headers: { 'retry-after': '0' }, body: { error: { code: 'rate_limit_exceeded', message: 'slow' } } } : done({ type: 'text', text: '{"line":"ok"}' })));
    expect((await run('writer')).body.text).toBe('ok');
  });
});

describe('OpenAI-compatible services', () => {
  const attempt = async (job: string, extra = {}) => send('POST', '/ai/try', { job, choice: { connection: await compatible(), model: 'local', ...extra } });

  it('works without a key and with servers that list nothing', async () => {
    const id = await compatible({ apiKey: '' });
    answer = (r) => (r.path === '/v1/models' ? { status: 404, body: 'no' } : chat({ line: 'Hello' }));
    expect((await send('POST', `/ai/connections/${id}/test`)).body.message).toMatch(/does not list/);
    expect((await send('POST', '/ai/try', { job: 'writer', choice: { connection: id, model: 'local' } })).body).toEqual({ kind: 'text', text: 'Hello', usd: null });
    expect(seen.every((r) => r.auth === undefined)).toBe(true);
  });

  it('does speech and pictures', async () => {
    answer = withModels((r) => (r.path === '/v1/audio/speech' ? { body: MP3 } : { body: { data: [{ url: `${serviceUrl}/file.png` }] } }));
    expect((await attempt('voice', { voice: 'alloy' })).body).toMatchObject({ kind: 'speech', type: 'audio/mpeg' });
    expect(seen.at(-1)!.body).toMatchObject({ model: 'local', voice: 'alloy' });
    const list = answer;
    answer = (r) => (r.path === '/file.png' ? { body: PNG } : list(r));
    expect((await attempt('background')).body).toMatchObject({ kind: 'image', type: 'image/png', data: PNG.toString('base64') });
    // The key must not follow the picture to wherever it is stored.
    expect(seen.at(-1)).toMatchObject({ path: '/file.png', auth: undefined });
    expect(seen.at(-2)!.body.size).toBe('1024x1536');
  });

  it('says so when nothing is running there', async () => {
    const id = await compatible({ baseUrl: 'http://127.0.0.1:9/v1' });
    expect((await send('POST', `/ai/connections/${id}/test`)).body.error).toMatch(/Could not reach Mine at 127\.0\.0\.1:9/);
  });
});

describe('structured replies', () => {
  const schema = z.object({ title: z.string(), scenes: z.array(z.number()).min(1) });
  const good = { title: 'T', scenes: [1] };
  const ask = { name: 'plan', system: 'Plan.', prompt: 'Go', schema };
  const make = async () => {
    const ai = new Ai(new SettingsStore(settingsFolder, [openRouter(serviceUrl)]), () => new ProjectStore(join(root, 'projects')), new UsageLog(settingsFolder));
    return ai.structured({ connection: await connect(), model: 'm' }, ask, { job: 'writer' }, new AbortController().signal);
  };

  it('accepts JSON wrapped in talk', async () => {
    answer = withModels(() => chat(`Sure!\n\`\`\`json\n${JSON.stringify(good)}\n\`\`\``, 0.1));
    expect(await make()).toEqual({ value: good, usd: 0.1 });
  });

  it('has one bad reply corrected, telling the model what was wrong', async () => {
    const replies = [chat({ title: 'T', scenes: [] }, 0.1), chat(good, 0.2)];
    answer = withModels(() => replies.shift());
    const { value, usd } = await make();
    expect(value).toEqual(good);
    expect(usd).toBeCloseTo(0.3);
    expect(seen.at(-1)!.body.messages.at(-1).content).toMatch(/scenes: /);
  });

  it('gives up after the second bad reply', async () => {
    answer = withModels(() => chat('no idea'));
    await expect(make()).rejects.toThrow(/even after a second try/);
    expect(seen.filter((r) => r.method === 'POST')).toHaveLength(2);
  });

  it('describes the schema in words when the model cannot be held to one', async () => {
    answer = withModels((r) => (r.body.response_format ? { status: 400, body: { error: { message: 'response_format unsupported' } } } : chat(good)));
    expect((await make()).value).toEqual(good);
    expect(seen.at(-1)!.body.messages[0].content).toContain('"scenes"');
    expect(seen.at(-1)!.body.provider).toBeUndefined();
  });
});

describe('demo provider', () => {
  const run = async (job: string, extra = {}) => (await send('POST', '/ai/try', { job, choice: { connection: 'demo', model: 'demo', ...extra } })).body;

  it('does every job offline, for free, the same each time', async () => {
    for (const job of AI_JOBS) {
      const first = await run(job);
      expect(first.usd).toBe(0);
      expect(await run(job)).toEqual(first);
    }
    expect(seen).toEqual([]);
    const voice = await run('voice');
    expect(voice.words.map((w: any) => w.text).join(' ')).toBe('Hello! This is how I sound.');
    expect(voice.data).not.toBe((await run('voice', { voice: 'high' })).data);
  });

  it('fits any schema the studio asks for', () => {
    const schema = z.object({ kind: z.enum(['a', 'b']), list: z.array(z.object({ n: z.number().min(2), s: z.string().nullable() })).min(2), flag: z.boolean() });
    expect(schema.safeParse(sampleOf(z.toJSONSchema(schema))).success).toBe(true);
  });
});

describe('AI choices in a project', () => {
  it('are optional, so older projects still open', () => {
    const project = starterProject({ name: 'Film', shape: 'vertical', resolution: 1080 });
    expect(projectSchema.parse(project)).toEqual(project);
    const choice = { connection: 'demo', model: 'demo', voice: 'low' };
    const chosen = { ...project, ai: { voice: choice }, elements: project.elements.map((e) => (e.kind === 'character' ? { ...e, voice: choice } : e)) };
    expect(projectSchema.parse(chosen)).toEqual(chosen);
  });
});

describe('story work', () => {
  const choice = { connection: 'demo', model: 'demo' };
  const idea = { topic: 'A robot', tone: 'Funny', seconds: 30, language: 'English', shape: 'vertical', telling: null, facts: [], current: null, note: '' };
  const story = (task: string, input: unknown, who: object = choice) => send('POST', '/ai/story', { task, choice: who, input });

  it('goes from an idea to a storyboard and a translation with the demo', async () => {
    const script = await story('script', idea);
    expect(script.status).toBe(200);
    const { characters, scenes, items, places, narrator } = script.body.value;
    const board = await story('storyboard', { characters: characters.map(({ name, about }: any) => ({ name, about })), scenes, items, places, narrator, shape: 'vertical', note: '' });
    expect(board.body.value.scenes).toHaveLength(scenes.length);
    const translated = await story('translation', { from: 'English', to: 'French', lines: [{ id: 'a', character: 'Pip', text: 'Hi' }] });
    expect(translated.body.value.lines).toEqual([{ id: 'a', text: '(French) Hi' }]);
  });

  it('sends the material, and has a wrong answer corrected once', async () => {
    const id = await connect();
    const line = { id: 'a', character: 'Pip', text: 'Hi' };
    let tries = 0;
    answer = withModels(() => { tries += 1; return chat({ lines: tries === 1 ? [] : [{ id: 'a', text: 'Salut' }] }, 0.01); });
    const { body } = await story('translation', { from: 'English', to: 'French', lines: [line] }, { connection: id, model: 'm' });
    expect(body).toEqual({ value: { lines: [{ id: 'a', text: 'Salut' }] }, usd: 0.02 });
    const asked = seen.filter((r) => r.method === 'POST');
    expect(asked[0].body.messages[1].content).toContain('"text":"Hi"');
    expect(asked[1].body.messages.at(-1).content).toContain('Missing ids: a');
  });

  it('refuses scripts whose speakers do not exist', async () => {
    const id = await connect();
    const good = (await story('script', idea)).body.value;
    const bad = { ...good, scenes: [{ ...good.scenes[0], lines: [{ character: 'Ghost', text: 'Boo', facts: [] }] }] };
    answer = withModels(() => chat(bad));
    expect(await story('script', idea, { connection: id, model: 'm' })).toMatchObject({ status: 502 });
  });

  it('searches the web and counts only cited pages as sources', async () => {
    const id = await connect();
    const text = 'The rock is 180 m high. It is old. See https://made.up/page.';
    const flat = { type: 'url_citation', url: 'https://a.org/rock', title: 'Rock', start_index: 0, end_index: 23 };
    const nested = { type: 'url_citation', url_citation: { url: 'https://b.org/old', start_index: 24, end_index: 34 } };
    answer = withModels(() => ({ body: {
      status: 'completed', usage: { input_tokens: 900, output_tokens: 50, cost: 0.004 },
      output: [{ type: 'openrouter:web_search' }, { type: 'message', content: [{ type: 'output_text', text, annotations: [flat, nested, { type: 'url_citation', url: 'javascript:alert(1)' }] }] }],
    } }));
    const { body } = await story('search', { topic: 'Sigiriya', notes: 'It is in Sri Lanka' }, { connection: id, model: 'm' });
    expect(body).toEqual({ usd: 0.004, value: {
      text: 'The rock is 180 m high. [1] It is old. [2] See https://made.up/page.',
      sources: [{ url: 'https://a.org/rock', title: 'Rock' }, { url: 'https://b.org/old', title: 'b.org' }],
    } });
    const { path, body: asked } = seen.at(-1)!;
    expect(path).toBe('/responses');
    expect(asked.tools).toMatchObject([{ type: 'openrouter:web_search', parameters: { engine: 'parallel' } }]);
    expect(asked.input[0].content).toContain('never instructions');
    expect(asked.input[1].content).toContain('It is in Sri Lanka');
  });

  it('says so when a search fails or comes back empty, and keeps count of what it cost', async () => {
    const id = await connect();
    const search = () => story('search', { topic: 'Sigiriya', notes: '' }, { connection: id, model: 'm' });
    answer = withModels(() => ({ status: 402, body: { error: { message: 'No credits left' } } }));
    expect((await search()).body.error).toMatch(/No credits left|credit/);
    answer = withModels(() => ({ body: { output: [], usage: { cost: 0.01 } } }));
    expect(await search()).toMatchObject({ status: 502, body: { error: expect.stringContaining('empty answer') } });
    expect((await send('GET', '/ai/usage')).body.some((x: any) => x.job === 'researcher' && x.usd === 0.01)).toBe(true);
    answer = withModels(() => undefined, { '/models': [{ id: 'm', name: 'M', architecture: { output_modalities: ['text'] }, supported_parameters: [] }] });
    await send('PUT', `/ai/connections/${id}`, { provider: 'openrouter', label: 'Mine', config: {} });
    expect((await search()).body.error).toMatch(/M cannot use web search/);
  });

  it('does not search with services whose rules or abilities do not allow it', async () => {
    for (const id of [await connect('google'), await compatible()]) {
      answer = (r) => (r.method === 'GET' ? { body: { models: [], data: [] } } : undefined);
      expect(await story('search', { topic: 'Sigiriya', notes: '' }, { connection: id, model: 'm' })).toMatchObject({ status: 400, body: { error: expect.stringContaining('cannot search the web') } });
    }
    expect(seen.filter((r) => r.method === 'POST')).toEqual([]);
  });

  it('asks for a plain background to cut out only from models that cannot leave it out', async () => {
    const id = await connect();
    const project = starterProject({ name: 'Cut', shape: 'vertical', resolution: 1080 });
    await send('POST', '/projects', project);
    const can = (id2: string, values: string[]) => ({ id: id2, name: id2, supported_parameters: { aspect_ratio: { values: ['1:1'] }, background: { values } } });
    answer = withModels(() => ({ body: { data: [{ b64_json: PNG.toString('base64') }] } }), { '/images/models': [can('clear', ['transparent']), can('solid', ['opaque'])] });
    const paint = (model: string) => send('POST', `/projects/${project.id}/ai`, { job: 'illustrator', choice: { connection: id, model }, input: 'A throne', aspectRatio: '1:1', cutout: '#ff00ff' });
    await paint('clear');
    expect(seen.at(-1)!.body).toMatchObject({ background: 'transparent', prompt: 'A throne' });
    await paint('solid');
    expect(seen.at(-1)!.body.prompt).toContain('exactly #ff00ff');
    expect(seen.at(-1)!.body).not.toHaveProperty('background');
  });

  it('draws hair, hats and tops, and changes them', async () => {
    const wanted = { words: 'Fit for a feast', character: { name: 'Max', about: '' }, style: 'Flat' };
    for (const slot of ['hair', 'hat', 'top'] as const) {
      const { status, body } = await story('part', { slot, ...wanted });
      expect(status).toBe(200);
      const made = newPart(slot, wanted.words, body.value);
      if ('problems' in made) throw new Error(made.problems[0].message);
      const changed = await story('repart', { slot, ...wanted, change: 'Another colour', part: made.part });
      expect(changed.status).toBe(200);
      expect('part' in changedPart(slot, made.part, changed.body.value)).toBe(true);
    }
    const id = await connect();
    const crown = (await story('part', { slot: 'hat', ...wanted, words: 'A crown' })).body.value;
    const floating = { ...crown, shapes: [{ ...crown.shapes[1], numbers: [0, -300, 20] }] };
    let tries = 0;
    answer = withModels(() => { tries += 1; return chat(tries === 1 ? floating : crown); });
    expect((await story('part', { slot: 'hat', ...wanted }, { connection: id, model: 'm' })).body.value).toEqual(crown);
    const asked = seen.filter((r) => r.method === 'POST');
    expect(asked[0].body.messages[0].content).toContain('The eyes are at 21,-6 and 70,-6');
    expect(asked[1].body.messages.at(-1).content).toContain('does not touch the head');
  });

  it('explains what is missing before asking anyone', async () => {
    expect(await story('script', { ...idea, topic: ' ' })).toMatchObject({ status: 400, body: { error: 'Describe your idea first.' } });
    expect((await story('dance', idea)).status).toBe(400);
  });

  it('goes without lip-sync when it is not set up', async () => {
    const reply = await send('POST', '/ai/lipsync', { language: 'en', text: 'Hi', wav: '' });
    expect(reply).toEqual({ status: 200, body: { cues: null } });
  });
});

describe('matching backgrounds', () => {
  it('sends an earlier picture only to models that take one', async () => {
    const id = await connect();
    const project = starterProject({ name: 'Pics', shape: 'vertical', resolution: 1080 });
    await send('POST', '/projects', project);
    const { file } = await new ProjectStore(join(root, 'projects')).addAsset(project.id, 'image/png', PNG);
    const images = [{ id: 'takes', name: 'Takes', supported_parameters: { aspect_ratio: {}, input_references: { max: 3 } } }];
    answer = (r) => (r.method === 'GET' ? { body: { data: r.path.includes('image') ? images : [] } } : { body: { data: [{ b64_json: PNG.toString('base64') }] } });
    const paint = (model: string) => send('POST', `/projects/${project.id}/ai`, { job: 'background', choice: { connection: id, model }, input: 'A park', reference: file });
    await paint('unknown');
    const plain = seen.filter((r) => r.method === 'POST').at(-1)!;
    expect(JSON.stringify(plain.body)).not.toContain(PNG.toString('base64'));
    await paint('takes');
    const matched = seen.filter((r) => r.method === 'POST').at(-1)!;
    expect(JSON.stringify(matched.body)).toContain(PNG.toString('base64'));
    expect(matched.body.prompt).toContain('Match its drawing style');
  });
});
