import { appendFile, mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApi } from '../server/index';
import { demo } from '../server/providers/demo';
import { typicalUse } from '../server/usage';
import { googleAiStudio } from '../server/providers/google';
import { wavFromPcm } from '../server/providers/media';
import { openAiCompatible } from '../server/providers/openaiCompatible';
import { openRouter } from '../server/providers/openrouter';
import type { UsageEntry } from '../src/ai/types';
import { exactDollars, groupUsage, priceOf, sumOf, within } from '../src/ai/usage';
import { starterProject } from '../src/document/templates';

const entry = (more: Partial<UsageEntry> = {}): UsageEntry => ({ at: '2026-12-10T12:00:00.000Z', job: 'voice', model: 'm', usd: 1, ...more });

describe('prices', () => {
  const text = { rates: { input: 0.001, output: 0.01 } };
  it('takes the word of the service over any list', () => {
    expect(priceOf({ usd: 0.5, input: 1000, output: 1000 }, text)).toEqual({ usd: 0.5 });
    expect(priceOf({ usd: 0 }, text)).toEqual({ usd: 0 });
  });
  it('estimates from list prices otherwise', () => {
    expect(priceOf({ input: 10, output: 5 }, { rates: { input: 0.5, output: 2 } })).toEqual({ usd: 15, estimated: true });
    expect(priceOf({ pictures: 2, input: 9 }, { rates: { picture: 0.04 } })).toEqual({ usd: 0.08, estimated: true });
    expect(priceOf({ characters: 100 }, { rates: { character: 0.01 } })).toEqual({ usd: 1, estimated: true });
    expect(priceOf({ seconds: 2, characters: 40 }, { rates: { input: 0.01, second: 1 } }).usd).toBeCloseTo(2.1);
  });
  it('never makes up a price', () => {
    for (const [used, model] of [[{}, text], [{ input: 5 }, text], [{ input: 5, output: 5 }, {}], [{ pictures: 1 }, undefined], [{ characters: 9 }, text]] as const) {
      expect(priceOf(used, model)).toEqual({ usd: null });
    }
  });
});

describe('adding up', () => {
  it('keeps estimates and unknown prices apart', () => {
    const sum = sumOf([entry(), entry({ usd: 0.5, estimated: true, used: { pictures: 1 } }), entry({ usd: null, used: { input: 7 } })]);
    expect(sum).toEqual({ requests: 3, usd: 1.5, estimated: 0.5, unknown: 1, input: 7, output: 0, pictures: 1, seconds: 0 });
  });
  it('groups the costliest first, under the latest name', () => {
    const named = (name: string, at: string, id = 'a') => entry({ at, project: { id, name } });
    const groups = groupUsage([named('New', '2026-12-02'), named('Old', '2026-12-01'), named('Other', '2026-12-03', 'b')], (e) => ({ key: e.project!.id, label: e.project!.name }));
    expect(groups.map((g) => [g.label, g.sum.usd])).toEqual([['New', 2], ['Other', 1]]);
  });
  it('goes by the calendar of the user', () => {
    const now = new Date(2026, 11, 24, 12);
    const at = (...when: [number, number, number, number?]) => entry({ at: new Date(...when).toISOString() });
    const entries = [at(2026, 11, 1, 0), at(2026, 10, 30, 23), at(2026, 10, 25, 0), at(2026, 10, 24, 23)];
    expect([within(entries, 'month', now), within(entries, 'days', now), within(entries, 'all', now)].map((x) => x.length)).toEqual([1, 3, 4]);
  });
  it('shows small amounts as more than nothing', () => {
    expect([0, 0.00002, 0.0012, 0.25, 3].map(exactDollars)).toEqual(['$0.00', '$0.00002', '$0.0012', '$0.25', '$3.00']);
  });
});

describe('what a request usually costs', () => {
  it('is the middle of at least three that worked', () => {
    const drawing = (usd: number | null, more: Partial<UsageEntry> = {}) => entry({ job: 'drawer', usd, ...more });
    expect(typicalUse([drawing(1), drawing(2)]).drawer).toEqual({});
    expect(typicalUse([drawing(1), drawing(9), drawing(2), drawing(null), drawing(50, { ended: 'failed' })]).drawer).toEqual({ m: 2 });
    expect(typicalUse([1, 2, 3, 40].map((usd) => drawing(usd))).drawer).toEqual({ m: 2.5 });
    expect(typicalUse([2, 2, 2].map((usd) => entry({ job: 'background', usd, used: { pictures: 2 } }))).background).toEqual({ m: 1 });
    // A long line costs more than a short one, so the price of one says nothing.
    expect(typicalUse([entry(), entry(), entry()])).toEqual({});
  });
});

describe('the record', () => {
  let root: string;
  let settingsFolder: string;
  let servers: Server[];
  let base: string;
  let serviceUrl: string;
  /** What the stand-in AI service answers. Undefined leaves the request hanging. */
  let answer: (path: string, body: any) => { status?: number; body: unknown } | undefined;
  const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString('base64');
  const project = starterProject({ name: 'Film', shape: 'vertical', resolution: 1080 });

  const listen = async (handler: Parameters<typeof createServer>[1]) => {
    const s = createServer(handler);
    await new Promise<void>((done) => { s.listen(0, '127.0.0.1', done); });
    servers.push(s);
    return `http://127.0.0.1:${(s.address() as AddressInfo).port}`;
  };
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'studio-usage-'));
    settingsFolder = join(root, 'settings');
    servers = [];
    serviceUrl = await listen(async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const text = Buffer.concat(chunks).toString();
      const reply = answer(req.url!, text ? JSON.parse(text) : undefined);
      if (!reply) return;
      res.writeHead(reply.status ?? 200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(reply.body));
    });
    const api = createApi(root, { settingsFolder, providers: [openRouter(serviceUrl), googleAiStudio(serviceUrl), openAiCompatible, demo] });
    base = await listen((req, res) => void api(req, res));
    await send('POST', '/projects', project);
  });
  afterEach(async () => {
    for (const s of servers) { s.closeAllConnections(); s.close(); }
    await rm(root, { recursive: true, force: true });
  });

  const send = async (method: string, path: string, body?: unknown, signal?: AbortSignal) =>
    (await fetch(base + path, { method, signal, headers: { 'content-type': 'application/json', origin: base }, body: body === undefined ? undefined : JSON.stringify(body) })).json();
  const usage = (query = ''): Promise<UsageEntry[]> => send('GET', `/ai/usage${query}`);
  const connect = async (provider: string, config: object = { apiKey: 'sk-secret-1' }) => (await send('POST', '/ai/connections', { provider, label: 'Mine', config })).id as string;
  const attempt = (job: string, choice: object, signal?: AbortSignal) => send('POST', '/ai/try', { job, choice }, signal);
  const chat = (content: string, usage: object = {}) => ({ body: { choices: [{ message: { content } }], usage } });

  /** Google's own example of an answer: 7 read, 23 written and 49 thought. */
  const GOOGLE_USAGE = { total_input_tokens: 7, total_cached_tokens: 0, total_output_tokens: 23, total_thought_tokens: 49, total_tokens: 79, total_tool_use_tokens: 0 };
  const google = (names: string[], content: object[], more: object = {}) => (path: string) => (path === '/interactions'
    ? { body: { status: 'completed', steps: [{ type: 'model_output', content }], usage: GOOGLE_USAGE, ...more } }
    : { body: { models: names.map((n) => ({ name: `models/${n}` })) } });

  it('prices Google answers from its list, with thinking charged as writing', async () => {
    const connection = await connect('google');
    answer = google(['gemini-3.5-flash-lite'], [{ type: 'text', text: '{"line":"Hi"}' }]);
    const result = await attempt('writer', { connection, model: 'gemini-3.5-flash-lite' });
    expect(result.usd).toBeCloseTo((7 * 0.3 + 72 * 2.5) / 1e6, 12);
    expect(result.estimated).toBe(true);
    const [noted] = await usage();
    expect(noted).toEqual({
      at: expect.any(String), job: 'writer', service: 'Mine', model: 'gemini-3.5-flash-lite', usd: result.usd, estimated: true,
      used: { input: 7, output: 72, thinking: 49, cached: 0 }, ms: expect.any(Number),
    });
  });

  it('measures speech and counts pictures', async () => {
    const connection = await connect('google');
    const sound = wavFromPcm(Buffer.alloc(24_000 * 2 * 3), 24_000).toString('base64');
    answer = google(['gemini-3.1-flash-tts-preview'], [{ type: 'audio', mime_type: 'audio/wav', data: sound }], { usage: undefined });
    await attempt('voice', { connection, model: 'gemini-3.1-flash-tts-preview' });
    answer = google(['gemini-3-pro-image'], [{ type: 'image', data: PNG }]);
    // Another connection, since the list of models is remembered.
    await attempt('background', { connection: await connect('google'), model: 'gemini-3-pro-image' });
    const [voice, picture] = await usage();
    expect(voice.used).toMatchObject({ seconds: 3, characters: 27 });
    expect(voice.usd).toBeCloseTo(3 * 25 * 20 / 1e6 + 27 / 4 / 1e6, 9);
    expect(picture).toMatchObject({ usd: 0.134, estimated: true, used: { pictures: 1 } });
  });

  it('notes each cartoon, both tries of a corrected answer, and nothing that was said', async () => {
    const connection = await connect('openrouter');
    const input = { from: 'English', to: 'French', lines: [{ id: 'a', character: 'Pip', text: 'Good evening' }] };
    const replies = ['{"lines":[]}', '{"lines":[{"id":"a","text":"Bonsoir"}]}'];
    answer = (path) => (path === '/chat/completions' ? chat(replies.shift()!, { cost: 0.01, prompt_tokens: 100, completion_tokens: 20 }) : { body: { data: [] } });
    await send('POST', `/ai/story?project=${project.id}`, { task: 'translation', choice: { connection, model: 'm' }, input });
    const noted = await usage(`?project=${project.id}`);
    expect(noted).toHaveLength(2);
    expect(noted[0]).toMatchObject({ job: 'translator', usd: 0.01, project: { id: project.id, name: 'Film' }, used: { input: 100, output: 20 } });
    expect(noted[0].estimated).toBeUndefined();
    expect(await usage('?project=other')).toEqual([]);
    const file = await readFile(join(settingsFolder, 'usage.jsonl'), 'utf8');
    for (const secret of ['Good evening', 'Bonsoir', 'sk-secret']) expect(file).not.toContain(secret);
  });

  it('counts answers that were paid for but could not be used', async () => {
    const connection = await connect('openrouter');
    answer = (path) => (path === '/chat/completions' ? chat('', { cost: 0.02 }) : { body: { data: [] } });
    expect((await attempt('writer', { connection, model: 'm' })).error).toMatch(/empty answer/);
    expect(await usage()).toMatchObject([{ usd: 0.02, ended: 'failed' }]);
  });

  it('counts thinking that never led to an answer', async () => {
    const connection = await connect('google');
    answer = google(['gemini-3.5-flash-lite'], [], { status: 'incomplete', usage: { total_input_tokens: 10, total_thought_tokens: 1000 } });
    expect((await attempt('writer', { connection, model: 'gemini-3.5-flash-lite' })).error).toMatch(/ran out of room/);
    const [noted] = await usage();
    expect(noted).toMatchObject({ ended: 'failed', estimated: true, used: { input: 10, output: 1000 } });
    expect(noted.usd).toBeCloseTo((10 * 0.3 + 1000 * 2.5) / 1e6, 12);
  });

  it('counts a cancelled request as one whose price is not known', async () => {
    const connection = await connect('openrouter');
    const stop = new AbortController();
    answer = (path) => {
      if (path !== '/chat/completions') return { body: { data: [] } };
      setTimeout(() => stop.abort(), 20);
      return undefined;
    };
    await expect(attempt('writer', { connection, model: 'm' }, stop.signal)).rejects.toThrow();
    await vi.waitFor(async () => expect(await usage()).toMatchObject([{ usd: null, ended: 'cancelled' }]));
  });

  it('leaves out the demo and requests that were turned down', async () => {
    await attempt('writer', { connection: 'demo', model: 'demo' });
    const connection = await connect('openrouter');
    answer = (path) => (path === '/chat/completions' ? { status: 402, body: { error: { message: 'No credit' } } } : { body: { data: [] } });
    expect((await attempt('writer', { connection, model: 'm' })).error).toMatch(/out of credit/);
    expect(await usage()).toEqual([]);
  });

  it('says how much a service without prices was used', async () => {
    const connection = await connect('openai-compatible', { baseUrl: serviceUrl });
    answer = (path) => (path === '/chat/completions' ? chat('{"line":"Hi"}', { prompt_tokens: 5, completion_tokens: 6 }) : { status: 404, body: {} });
    await attempt('writer', { connection, model: 'local' });
    expect(await usage()).toMatchObject([{ usd: null, used: { input: 5, output: 6 } }]);
  });

  it('outlives damage, renaming and deleting, and counts what cartoons noted before', async () => {
    const old = { at: '2026-11-01T10:00:00.000Z', job: 'voice', model: 'm', usd: null };
    const film = { ...starterProject({ name: 'Second', shape: 'vertical', resolution: 1080 }), spending: [old, { ...old, model: 'demo', usd: 0 }] };
    await send('POST', '/projects', film);
    const line = (name: string, id: string) => `\n${JSON.stringify(entry({ project: { id, name } }))}`;
    // Adding a service makes the settings folder.
    await connect('openrouter');
    await appendFile(join(settingsFolder, 'usage.jsonl'), `${line('Gone', 'gone')}\n{"at":"20${line('Before', film.id)}`);
    expect((await usage()).map((e) => [e.project!.name, e.usd])).toEqual([['Second', null], ['Gone', 1], ['Second', 1]]);
    // A copy did not cost anything.
    const { id } = await send('POST', `/projects/${film.id}/duplicate`, {});
    expect(await usage(`?project=${id}`)).toEqual([]);
  });
});
