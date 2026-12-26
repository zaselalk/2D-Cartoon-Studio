import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApi } from '../server/index';
import { googleAiStudio } from '../server/providers/google';
import { callEvents } from '../server/providers/http';
import { openAiCompatible } from '../server/providers/openaiCompatible';
import { openRouter } from '../server/providers/openrouter';
import type { Connection } from '../server/providers/types';
import { typicalWait } from '../server/usage';
import { askStory, loadFreeLeft, saveConnection, sendAnyway, tryAi, watchProgress } from '../src/api';
import { heard, inTime, sayProgress, slowBefore, slowNote } from '../src/ai/progress';
import { Tasks } from '../src/ai/tasks';
import type { ModelInfo, Progress } from '../src/ai/types';

const KEY = 'sk-secret-1234567890';
/** What the stand-in sends: pieces with a pause between them, and then an end, a silence or a broken line. */
interface Reply { status?: number; headers?: Record<string, string>; json?: unknown; pieces?: (string | Buffer)[]; every?: number; then?: 'end' | 'hang' | 'cut' }

let service: Server;
let url: string;
let asked: any[];
let gone: number;
let answer: (body: any, path: string) => Reply;
const open: Server[] = [];
const listen = async (handler: Parameters<typeof createServer>[1]) => {
  const s = createServer(handler as never);
  open.push(s);
  await new Promise<void>((done) => s.listen(0, '127.0.0.1', done));
  return s;
};
const at = (s: Server) => `http://127.0.0.1:${(s.address() as AddressInfo).port}`;

beforeEach(async () => {
  asked = [];
  gone = 0;
  service = await listen(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk as Buffer);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks).toString()) : undefined;
    if (req.method === 'POST') asked.push(body);
    res.on('close', () => { if (!res.writableEnded) gone += 1; });
    const { status = 200, headers, json, pieces, every = 1, then = 'end' } = answer(body, req.url!);
    res.writeHead(status, { ...headers, 'content-type': pieces ? 'text/event-stream; charset=utf-8' : 'application/json' });
    if (!pieces) return void res.end(JSON.stringify(json));
    for (const piece of pieces) {
      res.write(piece);
      await new Promise((done) => setTimeout(done, every));
    }
    if (then === 'end') res.end();
    if (then === 'cut') res.destroy();
  });
  url = at(service);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const s of open.splice(0)) {
    s.closeAllConnections();
    await new Promise((done) => s.close(done));
  }
});

const event = (data: unknown) => `data: ${JSON.stringify(data)}\n\n`;
const chat = (delta: object, more: object = {}) => event({ choices: [{ delta, ...more }] });
const DONE = 'data: [DONE]\n\n';
const connection = (extra = {}): Connection => ({ id: 'c', provider: 'p', label: 'Mine', config: { apiKey: KEY, baseUrl: url, ...extra } });
const request = { model: 'm', messages: [{ role: 'user' as const, content: 'Hi' }] };
const never = new AbortController().signal;
const failed = (work: Promise<unknown>) => work.then(() => { throw new Error('It should have failed.'); }, (e) => e);

describe('answers in pieces', () => {
  it('are put together, whatever way they were cut up', async () => {
    const whole = Buffer.from(`: OPENROUTER PROCESSING\n\n${chat({ role: 'assistant', content: '' })}${chat({ content: 'රජු 👑 ' })}${chat({ content: 'runs' }).replaceAll('\n', '\r\n')}${chat({}, { finish_reason: 'stop' })}${event({ choices: [], usage: { cost: 0.002, prompt_tokens: 5, completion_tokens: 9 } })}${DONE}`);
    for (const size of [1, 7, whole.length]) {
      answer = () => ({ pieces: Array.from({ length: Math.ceil(whole.length / size) }, (_, i) => whole.subarray(i * size, (i + 1) * size)), every: 0 });
      expect(await openRouter(url).generateText(connection(), request, never)).toEqual({ text: 'රජු 👑 runs', used: { usd: 0.002, input: 5, output: 9 } });
    }
    expect(asked[0]).toMatchObject({ stream: true });
    expect(asked[0]).not.toHaveProperty('reasoning');
    // Byte by byte takes a while on a slow computer.
  }, 30_000);

  it('tell how far they are, first thinking and then writing', async () => {
    answer = () => ({ pieces: [chat({ reasoning: 'x'.repeat(400) }), chat({ content: 'y'.repeat(40) }), chat({}, { finish_reason: 'stop' }), DONE] });
    const seen: Progress[] = [];
    await openRouter(url).generateText(connection(), request, never, (p) => seen.push(p));
    expect(seen[0]).toEqual({ thinking: true, tokens: 100 });
    expect(seen.at(-1)).toEqual({ thinking: false, tokens: 110 });
  });

  it('may take as long as they like while they keep coming, but not once they stop', async () => {
    const send = (reply: Reply, patience = { quietMs: 150 }) => {
      answer = () => reply;
      return callEvents({ service: 'Mine', url, body: {}, signal: never }, patience, () => {});
    };
    expect(await send({ pieces: [...Array.from({ length: 12 }, () => event({})), DONE], every: 30 })).toEqual({ ended: true });
    const quiet = await failed(send({ pieces: [event({})], then: 'hang' }));
    expect(quiet.message).toMatch(/Mine stopped answering/);
    // It may have been charged for, and says nothing about the next request.
    expect([quiet.providerStatus, quiet.used]).toEqual([0, {}]);
    const idle = await failed(send({ pieces: Array.from({ length: 20 }, () => ': busy\n\n'), every: 20, then: 'hang' }, { quietMs: 150, idleMs: 200 } as never));
    expect(idle.message).toMatch(/still there, but sent nothing/);
    await vi.waitFor(() => expect(gone).toBe(2));
  });

  it('are not taken for whole when the line breaks', async () => {
    for (const then of ['cut', 'end'] as const) {
      answer = () => ({ pieces: [chat({ content: '{"line":"Hal' })], then });
      const error = await failed(openRouter(url).generateText(connection(), request, never));
      expect(error.message).toMatch(/connection to OpenRouter was lost/);
      expect(error.used).toEqual({});
    }
    answer = () => ({ pieces: [chat({ content: 'Half' }, { finish_reason: 'length' }), DONE] });
    expect((await failed(openRouter(url).generateText(connection(), request, never))).message).toMatch(/ran out of room/);
  });

  it('can fail half way, without giving away the key', async () => {
    answer = () => ({ pieces: [chat({ content: 'Half' }), event({ error: { code: 429, message: `slow down ${KEY}` }, choices: [] })] });
    const error = await failed(openRouter(url).generateText(connection(), request, never));
    expect(error.message).toMatch(/limiting.*slow down …/);
    expect(error.providerStatus).toBe(429);
  });

  it('stop at once when cancelled', async () => {
    answer = () => ({ pieces: [chat({ content: 'Half' })], then: 'hang' });
    const stop = new AbortController();
    const error = await failed(openRouter(url).generateText(connection(), request, stop.signal, () => stop.abort()));
    expect(error.message).toBe('Cancelled.');
    await vi.waitFor(() => expect(gone).toBe(1));
  });

  it('are asked for whole from services that turn pieces down', async () => {
    answer = (body) => (body.stream ? { status: 400, json: { error: { message: 'Your organization must be verified to stream this model.' } } }
      : { json: { choices: [{ message: { content: 'Whole' } }] } });
    expect((await openAiCompatible.generateText(connection(), request, never)).text).toBe('Whole');
    expect(asked.map((x) => !!x.stream)).toEqual([true, false]);
    answer = () => ({ status: 400, json: { error: { message: 'No such model' } } });
    asked = [];
    expect((await failed(openAiCompatible.generateText(connection(), request, never))).message).toMatch(/No such model/);
    expect(asked).toHaveLength(1);
  });

  it('come from Google step by step', async () => {
    const step = (type: string, more: object) => `event: ${type}\n${event({ event_type: type, ...more })}`;
    const pieces = [
      step('interaction.created', { interaction: { id: 'v', status: 'in_progress' } }),
      step('step.start', { index: 0, step: { type: 'thought' } }), step('step.delta', { index: 0, delta: { type: 'thought_signature', signature: 'zz' } }), step('step.stop', { index: 0 }),
      step('step.start', { index: 1, step: { type: 'model_output' } }), step('step.delta', { index: 1, delta: { type: 'text', text: 'Hello ' } }), step('step.delta', { index: 1, delta: { type: 'text', text: 'there' } }),
      step('interaction.completed', { interaction: { id: 'v', status: 'completed', usage: { total_input_tokens: 7, total_output_tokens: 2, total_thought_tokens: 30 } } }),
      `event: done\n${DONE}`,
    ];
    answer = () => ({ pieces });
    const seen: Progress[] = [];
    expect(await googleAiStudio(url).generateText(connection(), { ...request, think: 'low' }, never, (p) => seen.push(p))).toEqual({ text: 'Hello there', used: { input: 7, output: 32, thinking: 30 } });
    expect(asked[0]).toMatchObject({ stream: true, store: false, generation_config: { thinking_level: 'low' } });
    expect([seen[0], seen.at(-1)]).toEqual([{ thinking: true, tokens: 0 }, { thinking: false, tokens: 3 }]);
    answer = () => ({ pieces: pieces.slice(0, 6) });
    expect((await failed(googleAiStudio(url).generateText(connection(), request, never))).message).toMatch(/was lost/);
    answer = () => ({ pieces: [...pieces.slice(0, 6), step('error', { error: { message: 'Deadline expired', code: 'gateway_timeout' } })] });
    expect((await failed(googleAiStudio(url).generateText(connection(), request, never))).message).toMatch(/Deadline expired/);
  });
});

describe('thinking less', () => {
  it('is offered only for models that are known to allow it', async () => {
    const reasoning: Record<string, unknown> = {
      levels: { mandatory: true, supported_efforts: ['high', 'medium', 'low'], default_effort: 'medium' }, any: { supported_efforts: null }, off: { mandatory: false },
      few: { mandatory: false, supported_efforts: ['high', 'none'] }, fixed: { mandatory: true }, already: { supported_efforts: ['high', 'low'], default_effort: 'low' }, none: undefined,
    };
    answer = () => ({ json: { data: Object.entries(reasoning).map(([id, r]) => ({ id, name: id, architecture: { output_modalities: ['text'] }, reasoning: r })) } });
    const models: ModelInfo[] = await openRouter(url).listModels(connection(), 'text', never);
    expect(Object.fromEntries(models.map((m) => [m.id, m.thinksLess]))).toEqual({ levels: 'low', any: 'low', off: 'none', few: 'none', fixed: undefined, already: undefined, none: undefined });
    answer = () => ({ pieces: [chat({ content: 'ok' }), DONE] });
    for (const think of ['low', 'none'] as const) await openRouter(url).generateText(connection(), { ...request, think }, never);
    expect(asked.map((x) => x.reasoning)).toEqual([{ effort: 'low' }, { enabled: false }]);
  });
});

describe('from the service to the page', () => {
  const listed: Reply = { json: { data: [{ id: 'm', name: 'M', architecture: { output_modalities: ['text'] }, reasoning: { supported_efforts: ['low'] } }] } };
  let folder: string;
  let id: string;
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'studio-live-'));
    const api = createApi(folder, { settingsFolder: join(folder, 'settings'), providers: [openRouter(url)] });
    const studio = await listen((req, res) => { req.url = req.url!.replace(/^\/api/, ''); void api(req, res); });
    const base = at(studio);
    const real = fetch;
    vi.stubGlobal('fetch', (path: string, init: RequestInit = {}) => real(path.startsWith('/') ? base + path : path, path.startsWith('/') ? { ...init, headers: { ...init.headers, origin: base } } : init));
    answer = () => listed;
    const response = await fetch('/api/ai/connections', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ provider: 'openrouter', label: 'Mine', config: { apiKey: KEY } }) });
    ({ id } = await response.json());
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));

  const lines = { lines: [{ id: 'a', text: 'Bonjour tout le monde, et bienvenue au château du roi !' }] };
  const ask = (signal: AbortSignal, think?: 'less') => askStory('none', 'translation', { connection: id, model: 'm', ...(think ? { think } : {}) }, {
    from: 'English', to: 'French', lines: [{ id: 'a', character: 'King', text: 'Hello everyone, and welcome to the castle of the king!' }],
  }, signal);
  const replies = (...all: Reply[]) => { answer = (body) => (body ? all.shift()! : listed); };

  it('brings news of the answer, the answer, and how long it took', async () => {
    const text = JSON.stringify(lines);
    replies({ pieces: [chat({ reasoning: 'hmm '.repeat(100) }), chat({ content: text.slice(0, 40) }), chat({ content: text.slice(40) }), DONE], every: 30 });
    const stop = new AbortController();
    const news: Progress[] = [];
    watchProgress(stop.signal, (p) => news.push(p));
    const got = await ask(stop.signal, 'less');
    expect(got.value).toEqual(lines);
    expect(news[0]).toEqual({ thinking: true, tokens: 100 });
    expect(news.some((p) => !p.thinking)).toBe(true);
    expect(asked[0].reasoning).toEqual({ effort: 'low' });
    const noted = JSON.parse((await readFile(join(folder, 'settings', 'usage.jsonl'), 'utf8')).trim());
    expect(noted.ms).toBeGreaterThan(50);
  });

  it('says that an answer is being corrected, and what went wrong at the end', async () => {
    replies({ pieces: [chat({ content: 'not JSON' }), DONE] }, { pieces: [chat({ content: JSON.stringify(lines) }), DONE] });
    const stop = new AbortController();
    const news: Progress[] = [];
    watchProgress(stop.signal, (p) => news.push(p));
    expect((await ask(stop.signal)).value).toEqual(lines);
    expect(news[0].again).toBeUndefined();
    expect(news.at(-1)!.again).toBe(true);
    replies({ pieces: [chat({ content: '{"lin' })], every: 20, then: 'cut' });
    const error = await failed(ask(new AbortController().signal));
    expect(error).toMatchObject({ status: 502 });
    expect(error.message).toMatch(/connection to OpenRouter was lost/);
    replies({ status: 402, json: { error: { message: 'no' } } });
    expect(await failed(ask(new AbortController().signal))).toMatchObject({ reason: 'credit' });
  });
});

describe('free requests', () => {
  const key = (remaining: number) => ({ json: { data: { free_model_daily_requests: { used: 50 - remaining, limit: 50, remaining } } } });
  const models: Reply = { json: { data: ['m', 'm:free'].map((id) => ({ id, name: id, architecture: { output_modalities: ['text'] } })) } };
  let folder: string;
  let id: string;
  let left: number;
  let paths: string[];
  beforeEach(async () => {
    folder = await mkdtemp(join(tmpdir(), 'studio-free-'));
    const api = createApi(folder, { settingsFolder: join(folder, 'settings'), providers: [openRouter(url)] });
    const base = at(await listen((req, res) => { req.url = req.url!.replace(/^\/api/, ''); void api(req, res); }));
    const real = fetch;
    vi.stubGlobal('fetch', (path: string, init: RequestInit = {}) => real(path.startsWith('/') ? base + path : path, path.startsWith('/') ? { ...init, headers: { ...init.headers, origin: base } } : init));
    left = 1;
    paths = [];
    answer = (body, path) => {
      paths.push(path);
      return path === '/key' ? key(left) : body ? { pieces: [chat({ content: '{"line":"Hi"}' }), DONE] } : models;
    };
    ({ id } = await saveConnection({ provider: 'openrouter', label: 'Mine', config: { apiKey: KEY } }));
  });
  afterEach(() => rm(folder, { recursive: true, force: true }));
  const ask = (model: string) => tryAi({ job: 'writer', choice: { connection: id, model } }, never);

  it('are held back when none are left, unless they are to be sent anyway', async () => {
    await ask('m:free');
    const error = await failed(ask('m:free'));
    expect(error).toMatchObject({ reason: 'limited', held: id });
    expect(error.waitMs).toBeGreaterThan(0);
    expect(error.message).toMatch(/all 50 free requests/);
    expect(asked).toHaveLength(1);
    expect(paths.filter((p) => p === '/key')).toHaveLength(1);
    // What costs something has no such limit.
    await ask('m');
    expect(asked).toHaveLength(2);
    left = 0;
    expect((await loadFreeLeft(id, true)).left).toMatchObject({ used: 50, limit: 50, remaining: 0, perMinute: 20 });
    await sendAnyway(id);
    await ask('m:free');
    expect(asked).toHaveLength(3);
    // Nothing that was held back is noted as a request.
    const noted = (await readFile(join(folder, 'settings', 'usage.jsonl'), 'utf8')).trim().split('\n');
    expect(noted).toHaveLength(3);
  });

  it('are still sent when the count cannot be read', async () => {
    const usual = answer;
    answer = (body, path) => (path === '/key' ? { json: { data: {} } } : usual(body, path));
    await ask('m:free');
    expect(asked).toHaveLength(1);
    expect((await failed(loadFreeLeft(id, true))).message).toMatch(/did not say how many/);
  });

  it('wait as long as OpenRouter says when it refuses one all the same', async () => {
    const usual = answer;
    answer = (body, path) => (body ? { status: 429, json: { error: { message: 'Rate limit exceeded: free-models-per-day' } }, headers: { 'x-ratelimit-reset': String(Date.now() + 3_600_000) } } : usual(body, path));
    const error = await failed(ask('m:free'));
    expect(error).toMatchObject({ reason: 'limited', held: undefined });
    expect(error.waitMs).toBeGreaterThan(3_590_000);
    expect(asked).toHaveLength(1);
  });
});

describe('saying how it goes', () => {
  it('uses few words and round numbers', () => {
    expect([inTime(0.4), inTime(59), inTime(60), inTime(150.9)]).toEqual(['0 s', '59 s', '1 min', '2 min 30 s']);
    expect(sayProgress({ thinking: true, tokens: 0 })).toBe('Thinking');
    expect(sayProgress({ thinking: true, tokens: 2437 })).toBe('Thinking, about 2,400 tokens so far');
    expect(sayProgress({ thinking: false, tokens: 9 })).toBe('Writing');
    expect(sayProgress({ thinking: true, tokens: 50, again: true })).toMatch(/^Correcting its answer/);
  });

  it('warns about a slow model once that is clear', () => {
    const after = (tokens: number) => ({ since: 0, first: 0, progress: { thinking: true, tokens } });
    const note = (seconds: number, tokens: number, less = false) => slowNote('writer', less, after(tokens), seconds * 1000);
    expect(note(10, 160)).toBe('');
    expect(note(60, 960)).toMatch(/about 9 minutes in all/);
    expect(note(60, 960, true)).toMatch(/about 4 minutes/);
    expect(note(60, 9000)).toBe('');
    expect(note(60, 4000)).toBe('');
    expect(note(400, 9000)).toBe('');
    expect(note(900, 20_000)).toMatch(/longer than usual/);
    expect(slowNote(undefined, false, after(960), 60_000)).toBe('');
    expect([slowBefore(undefined), slowBefore(40), slowBefore(600)]).toEqual(['', '', 'Slow: it took about 10 minutes before']);
    const first = heard(undefined, 0, { thinking: true, tokens: 1 }, 1000);
    expect(heard(first, 0, { thinking: false, tokens: 9 }, 5000).first).toBe(1000);
    expect(heard(first, 0, { thinking: false, tokens: 9, again: true }, 5000).first).toBe(5000);
  });

  it('knows how long models took', () => {
    const entry = (ms: number | undefined, more = {}) => ({ at: '', job: 'writer', model: 'm', usd: 0, ms, ...more });
    expect(typicalWait([entry(600_000), entry(20_000, { ended: 'failed' }), entry(undefined), entry(5000, { job: 'voice' })])).toEqual({ writer: { m: 600 } });
  });

  it('keeps it with the task until that is done or cancelled', async () => {
    const tasks = new Tasks();
    let finish = () => {};
    let signal: AbortSignal;
    const done = tasks.run('script', (s) => { signal = s; return new Promise((r) => { finish = r; }); });
    expect(tasks.get('script')!.live).toBeUndefined();
    finish();
    expect(await done).toBe(true);
    expect(tasks.get('script')).toBeUndefined();
    expect(signal!.aborted).toBe(false);
  });
});
