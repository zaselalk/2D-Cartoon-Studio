import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError } from '../src/api';
import { clock, inTime, isLimited } from '../src/ai/progress';
import { Queue } from '../src/ai/queue';
import { Tasks } from '../src/ai/tasks';
import { starterProject } from '../src/document/templates';
import { OpenProject } from '../src/projectStore';
import { FreeLimits } from '../server/freeLimits';
import { ProviderError } from '../server/errors';
import type { Connection, ProviderAdapter } from '../server/providers/types';

const connection: Connection = { id: 'c', provider: 'openrouter', label: 'Mine', config: {} };
const never = new AbortController().signal;
const failed = (work: Promise<unknown>) => work.then(() => { throw new Error('It should have failed.'); }, (e) => e);
const HOUR = 3_600_000;

describe('limits on free requests', () => {
  let now: number;
  let left: { used: number; limit: number; remaining: number };
  let looks: number;
  let broken: boolean;
  const adapter = {
    info: { label: 'OpenRouter' },
    freeLimit: { isFree: isLimited, perMinute: 20, left: async () => { looks += 1; if (broken) throw new Error('no'); return { ...left }; } },
  } as unknown as ProviderAdapter;
  let limits: FreeLimits;
  const send = (model = 'a/b:free') => limits.allow(connection, adapter, model, never);
  beforeEach(() => {
    now = Date.UTC(2026, 11, 25, 9, 30);
    left = { used: 47, limit: 50, remaining: 3 };
    looks = 0;
    broken = false;
    limits = new FreeLimits(() => now);
  });

  it('holds a request back once today is used up, and says until when', async () => {
    await Promise.all([send(), send(), send()]);
    // One look was enough for all three, since what is sent is counted along.
    expect(looks).toBe(1);
    const error: ProviderError = await failed(send());
    expect(error).toBeInstanceOf(ProviderError);
    expect(error).toMatchObject({ providerStatus: 429, held: 'c', waitMs: 14.5 * HOUR + 1000 });
    expect(error.message).toContain(`all 50 free requests that OpenRouter allows you today. There are new ones from ${clock(Date.UTC(2026, 11, 26))}, in 14 h 30 min`);
    expect(await limits.left(connection, adapter)).toEqual({ used: 50, limit: 50, remaining: 0, resetsAt: Date.UTC(2026, 11, 26), perMinute: 20 });
  });

  it('starts anew the next day, and looks again after a while', async () => {
    left.remaining = 0;
    await failed(send());
    left.remaining = 50;
    now = Date.UTC(2026, 11, 26) - 5000;
    await send();
    expect(looks).toBe(2);
    now += 6000;
    await send();
    expect(looks).toBe(3);
  });

  it('leaves models alone that the limit is not for', async () => {
    left.remaining = 0;
    await send('a/b');
    await limits.allow(connection, { info: adapter.info } as ProviderAdapter, 'a/b:free', never);
    expect(looks).toBe(0);
    expect(await limits.left(connection, { info: adapter.info } as ProviderAdapter)).toBeNull();
  });

  it('counts the minute itself, which the service does not tell', async () => {
    left = { used: 0, limit: 1000, remaining: 1000 };
    for (let i = 0; i < 20; i += 1) { await send(); now += 1000; }
    const error: ProviderError = await failed(send());
    expect(error).toMatchObject({ held: 'c', waitMs: 41_000 });
    expect(error.message).toContain('20 free requests a minute');
    now += 41_000;
    await send();
  });

  it('never stops anything because it could not look, or once it is told not to', async () => {
    broken = true;
    await send();
    broken = false;
    left.remaining = 0;
    await failed(send());
    limits.ignore('c');
    await send();
    now += 24 * HOUR;
    await failed(send());
  });
});

describe('asking to wait', () => {
  beforeEach(() => { vi.useFakeTimers({ now: Date.UTC(2026, 11, 25, 9, 30) }); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  const full = (waitMs?: number, held?: string) => new ApiError('Full.', 502, 'limited', waitMs, held);
  const settle = () => vi.advanceTimersByTimeAsync(0);

  it('sends it by itself once there is room, and only when that was wanted', async () => {
    const tasks = new Tasks();
    let tries = 0;
    const done = tasks.run('script', async () => { tries += 1; if (tries === 1) throw full(14 * HOUR, 'c'); });
    await settle();
    expect(tasks.get('script')).toMatchObject({ running: false, error: 'Full.', wait: { held: 'c', chosen: false } });
    expect(tasks.anyRunning()).toBe(false);
    await vi.advanceTimersByTimeAsync(HOUR);
    tasks.waitFor('script');
    expect(tasks.get('script')).toMatchObject({ error: '', wait: { chosen: true } });
    expect(tasks.anyRunning()).toBe(true);
    await vi.advanceTimersByTimeAsync(12 * HOUR);
    expect(tries).toBe(1);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(await done).toBe(true);
    expect(tries).toBe(2);
    expect(tasks.get('script')).toBeUndefined();
  });

  it('can be cancelled, or replaced by asking again', async () => {
    const tasks = new Tasks();
    const first = tasks.run('script', async () => { throw full(); });
    await settle();
    expect(tasks.get('script')!.wait!.until).toBe(Date.now() + 60_000);
    tasks.waitFor('script');
    tasks.cancel('script');
    expect(await first).toBe(false);
    expect(tasks.get('script')).toBeUndefined();
    const second = tasks.run('script', async () => { throw full(); });
    await settle();
    expect(await tasks.run('script', async () => {})).toBe(true);
    expect(await second).toBe(false);
    await vi.advanceTimersByTimeAsync(HOUR);
    expect(tasks.get('script')).toBeUndefined();
  });

  it('does not go to another model than the one it waited for', async () => {
    let models = 'free';
    const tasks = new Tasks(() => models);
    let tries = 0;
    const done = tasks.run('script', async () => { tries += 1; throw full(HOUR, 'c'); });
    await settle();
    tasks.waitFor('script');
    models = 'costly';
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    expect(await done).toBe(false);
    expect(tries).toBe(1);
    expect(tasks.get('script')).toMatchObject({ running: false, wait: undefined, error: expect.stringMatching(/not sent/) });
    expect(tasks.anyRunning()).toBe(false);
    // The same when they were changed before that was decided.
    for (const decide of [() => tasks.waitFor('script'), () => tasks.sendAnyway('script')]) {
      const next = tasks.run('script', async () => { tries += 1; throw full(HOUR, 'c'); });
      await settle();
      models += '!';
      await decide();
      expect(await next).toBe(false);
    }
    expect(tries).toBe(3);

    const open = new OpenProject(starterProject({ name: 'T', shape: 'vertical', resolution: 1080 }), false);
    let asked = 0;
    const queue = new Queue(open, async () => { asked += 1; throw full(HOUR, 'c'); });
    const [scene] = open.getState().project.scenes;
    queue.add([{ kind: 'voice', sceneId: scene.id, clipId: scene.clips.find((c) => c.type === 'dialogue')!.id }]);
    await settle();
    queue.waitForRoom();
    open.update((p) => ({ ...p, ai: { ...p.ai, voice: { connection: 'other', model: 'costly' } } }));
    await vi.advanceTimersByTimeAsync(2 * HOUR);
    expect(asked).toBe(1);
    expect(queue.getState()).toMatchObject({ paused: true, resting: null });
    queue.end();
  });

  it('can be sent anyway, for accounts without a limit', async () => {
    const asked: string[] = [];
    vi.stubGlobal('fetch', async (path: string) => { asked.push(path); return new Response('{}'); });
    const tasks = new Tasks();
    let tries = 0;
    const done = tasks.run('script', async () => { tries += 1; if (tries === 1) throw full(HOUR, 'c'); });
    await settle();
    await tasks.sendAnyway('script');
    expect(await done).toBe(true);
    expect(asked).toEqual(['/api/ai/connections/c/send-anyway']);
  });

  it('works for the queue too', async () => {
    const open = new OpenProject(starterProject({ name: 'T', shape: 'vertical', resolution: 1080 }), false);
    let room = false;
    const made: string[] = [];
    const queue = new Queue(open, async (_open, item) => { if (!room) throw full(14 * HOUR, 'c'); made.push(item.kind); });
    const { project } = open.getState();
    queue.add(project.scenes.flatMap((s) => s.clips.flatMap((c) => (c.type === 'dialogue' ? [{ kind: 'voice' as const, sceneId: s.id, clipId: c.id }] : []))).slice(0, 2));
    await settle();
    expect(queue.getState().blocked).toMatchObject([{ message: 'Full.', held: 'c', until: Date.now() + 14 * HOUR }]);
    queue.waitForRoom();
    expect(queue.getState()).toMatchObject({ blocked: [], resting: Date.now() + 14 * HOUR });
    await vi.advanceTimersByTimeAsync(13 * HOUR);
    expect(made).toEqual([]);
    room = true;
    await vi.advanceTimersByTimeAsync(HOUR + 60_000);
    expect(made.length).toBeGreaterThan(0);
    expect(queue.getState().jobs).toEqual([]);
    queue.end();
  });

  it('says long times in hours', () => {
    expect([inTime(3600), inTime(52_210), inTime(52_210, true), inTime(23)]).toEqual(['1 h', '14 h 30 min', '14 h 31 min', '23 s']);
  });
});
