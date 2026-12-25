import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { groupSize, jobFor, type Maker, notAskedFor, Queue } from '../src/ai/queue';
import type { Item } from '../src/ai/work';
import { ApiError } from '../src/api';
import { addClip, addElement, addPiece, removeClip, setVoice, updateElement } from '../src/document/edit';
import type { Project } from '../src/document/schema';
import { allLines } from '../src/document/takes';
import { starterProject } from '../src/document/templates';
import { OpenProject } from '../src/projectStore';

/** Nine lines, two places and some things, one of them drawn. */
const cartoon = (): Project => {
  let p = starterProject({ name: 'Film', shape: 'vertical', resolution: 1080 });
  const [{ scene, clip }] = allLines(p);
  for (let i = allLines(p).length; i < 9; i += 1) p = addClip(p, scene.id, { ...clip, id: `line-${i}`, start: { at: i } });
  const s = p.scenes[0].id;
  p = addElement(addElement(p, s, 'place', 'hill'), s, 'place', 'sea');
  for (const id of ['stone', 'boat', 'flag', 'car', 'cat', 'cup']) p = addElement(p, s, 'thing', id);
  p = addPiece(p, 'hill', 'stone', 'stone-1');
  p = { ...p, scenes: p.scenes.map((x) => ({ ...x, placed: x.placed.filter((c) => !['stone', 'boat', 'flag', 'car', 'cat', 'cup'].includes(c.elementId)) })) };
  for (const id of ['stone', 'boat', 'flag']) p = updateElement(p, id, 'thing', (e) => ({ ...e, art: 'painted' }));
  for (const id of ['car', 'cat', 'cup']) p = updateElement(p, id, 'thing', (e) => ({ ...e, art: 'drawn' }));
  return p;
};
const voices = (p: Project): Item[] => allLines(p).map(({ scene, clip }) => ({ kind: 'voice', sceneId: scene.id, clipId: clip.id }));
const thing = (elementId: string): Item => ({ kind: 'element', elementId });
const place = (placeId: string): Item => ({ kind: 'picture', placeId });
const nameOf = (item: Item) => (item.kind === 'voice' ? item.clipId : item.kind === 'picture' ? item.placeId : item.elementId);
type Drawn = { names: string[]; signals: AbortSignal[]; stop: AbortSignal; done: (again?: string[]) => void; fail: (error: unknown) => void };
/** A queue that draws together, also finished by hand. */
function grouping() {
  const open = new OpenProject(cartoon(), false);
  const [groups, single]: [Drawn[], { name: string; done: () => void }[]] = [[], []];
  const queue = new Queue(open, (_, item) => new Promise((done) => { single.push({ name: nameOf(item), done }); }), (_, jobs, stop) => new Promise((done, fail) => {
    groups.push({ names: jobs.map((j) => nameOf(j.item)), signals: jobs.map((j) => j.signal), stop, fail, done: (again = []) => done(jobs.map((j) => j.item).filter((i) => again.includes(nameOf(i)))) });
  }));
  return { open, queue, groups, single };
}

interface Call { name: string; item: Item; language: string; merge: string; signal: AbortSignal; done: () => void; fail: (error: unknown) => void }
/** A queue whose work is finished by hand. */
function setUp(project = cartoon(), persistent = false) {
  const open = new OpenProject(project, persistent);
  const calls: Call[] = [];
  const maker: Maker = (_, item, language, merge, signal) => new Promise((done, fail) => {
    calls.push({ name: nameOf(item), item, language, merge, signal, done, fail });
  });
  const queue = new Queue(open, maker);
  return { open, queue, calls, names: () => calls.map((c) => c.name), states: () => queue.getState().jobs.map((j) => j.state) };
}
const settle = () => vi.advanceTimersByTimeAsync(0);
const tooMany = (waitMs?: number) => new ApiError('Too many.', 502, 'limited', waitMs);
const waiting = (q: Queue) => q.getState().jobs.filter((j) => j.state === 'waiting').length;

let stored: Map<string, string>;
beforeEach(() => {
  vi.useFakeTimers();
  stored = new Map();
  vi.stubGlobal('localStorage', { getItem: (k: string) => stored.get(k) ?? null, setItem: (k: string, v: string) => stored.set(k, v), removeItem: (k: string) => stored.delete(k) });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('the queue', () => {
  it('makes a few of each kind side by side, and leaves room for saving', async () => {
    const { queue, calls, open } = setUp();
    queue.add([...voices(open.getState().project).slice(0, 4), thing('car'), thing('cat'), thing('cup'), place('hill'), place('sea'), thing('boat'), thing('flag')]);
    const kinds = () => calls.map(({ item, name }) => (item.kind === 'voice' ? 'voice' : ['car', 'cat', 'cup'].includes(name) ? 'drawing' : 'painting'));
    const count = (kind: string) => kinds().filter((k) => k === kind).length;
    expect([count('voice'), count('drawing'), count('painting')]).toEqual([3, 2, 0]);
    for (const call of calls.filter(({ item }) => item.kind === 'voice')) call.done();
    await settle();
    expect([count('voice'), count('drawing'), count('painting')]).toEqual([4, 2, 2]);
    calls[5].done();
    await settle();
    expect([count('voice'), count('drawing'), count('painting')]).toEqual([4, 2, 3]);
  });

  it('asks once, however often it is pressed', async () => {
    const { queue, calls, open, names } = setUp();
    const lines = voices(open.getState().project).slice(0, 8);
    for (let press = 0; press < 3; press += 1) for (const line of lines) queue.add([line]);
    for (let i = 0; i < 8; i += 1) { calls[i].done(); await settle(); }
    expect(names()).toEqual(lines.map(nameOf));
    expect(queue.getState()).toMatchObject({ jobs: [], done: 8 });
    // Once it is finished, it can be made again.
    queue.add([lines[0]]);
    expect(calls).toHaveLength(9);
    expect(queue.getState().done).toBe(0);
  });

  it('undoes what one press asked for together, and reads the words when a line is begun', () => {
    const { queue, calls, open } = setUp();
    const lines = voices(open.getState().project);
    queue.add(lines.slice(0, 2));
    queue.add([lines[2]]);
    expect(calls[0].merge).toBe(calls[1].merge);
    expect(calls[2].merge).not.toBe(calls[0].merge);
    expect(calls[0].merge).toMatch(/^drag:/);
  });

  it('paints a place before the things seen in it', async () => {
    const { queue, calls, names } = setUp();
    queue.add([thing('stone'), thing('boat'), place('hill')]);
    expect(names()).toEqual(['boat', 'hill']);
    calls[1].done();
    await settle();
    expect(names()).toEqual(['boat', 'hill', 'stone']);
  });

  it('does not wait for a place that failed', async () => {
    const { queue, calls, names } = setUp();
    queue.add([thing('stone'), place('hill')]);
    calls[0].fail(new Error('Declined.'));
    await settle();
    expect(names()).toEqual(['hill', 'stone']);
  });

  it('goes on after a failure, and tries it again when asked', async () => {
    const { queue, calls, open } = setUp();
    const p = open.getState().project;
    queue.add(voices(p).slice(0, 5));
    calls[0].fail(new Error('Declined.'));
    await settle();
    expect(calls).toHaveLength(4);
    expect(jobFor(queue.getState(), calls[0].item, 'en')).toMatchObject({ state: 'failed', error: 'Declined.' });
    for (const call of calls) call.done();
    await settle();
    calls[4].done();
    await settle();
    expect(queue.getState().jobs).toHaveLength(1);
    expect(notAskedFor(queue.getState(), voices(p), 'en')).toHaveLength(9);
    queue.retryFailed();
    expect(calls[5].name).toBe(calls[0].name);
    calls[5].done();
    await settle();
    expect(queue.getState().jobs).toEqual([]);
  });

  it('waits when there were too many requests, tries one, and then goes on', async () => {
    const { queue, calls, open, states } = setUp();
    queue.add(voices(open.getState().project).slice(0, 5));
    for (const call of calls.slice(0, 3)) call.fail(tooMany());
    await settle();
    expect(states()).toEqual(Array(5).fill('waiting'));
    expect(queue.getState().resting).toBe(Date.now() + 15_000);
    await vi.advanceTimersByTimeAsync(14_000);
    expect(calls).toHaveLength(3);
    await vi.advanceTimersByTimeAsync(1100);
    expect(calls).toHaveLength(4);
    calls[3].done();
    await settle();
    expect(calls).toHaveLength(7);
    expect(queue.getState()).toMatchObject({ resting: null, blocked: [] });
  });

  it('waits as long as the service says, and leaves a long wait to the user', async () => {
    const { queue, calls, open } = setUp();
    queue.add(voices(open.getState().project).slice(0, 1));
    calls[0].fail(tooMany(40_000));
    await settle();
    await vi.advanceTimersByTimeAsync(39_000);
    expect(calls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2000);
    calls[1].fail(tooMany(3_600_000));
    await settle();
    expect(queue.getState().blocked).toEqual([{ service: 'demo', message: 'Too many.', until: Date.now() + 3_600_000, models: expect.any(String) }]);
  });

  it('stops asking when it is still too many after several waits', async () => {
    const { queue, calls, open } = setUp();
    queue.add(voices(open.getState().project).slice(0, 2));
    calls[1].done();
    for (let i = 0; i < 5; i += 1) {
      calls.at(-1)!.fail(tooMany());
      if (i === 0) calls[0].fail(tooMany());
      await vi.advanceTimersByTimeAsync(61_000);
    }
    const sent = calls.length;
    expect(queue.getState().blocked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(600_000);
    expect(calls).toHaveLength(sent);
    expect(queue.isBusy()).toBe(false);
  });

  it('stops only the service that refuses everything', async () => {
    const project = cartoon();
    const [first] = allLines(project);
    const { queue, calls, open } = setUp(setVoice(project, first.clip.elementId, { connection: 'other', model: 'm', voice: 'v' }));
    const lines = voices(project);
    const other = allLines(project).filter(({ clip }) => clip.elementId === first.clip.elementId).length;
    expect(other).toBeGreaterThan(3);
    queue.add([...lines, thing('car')]);
    for (const call of [...calls]) if (call.item.kind === 'voice' && open.getState().project) call.fail(new ApiError('Wrong key.', 502, 'key'));
    await settle();
    const { blocked } = queue.getState();
    expect(blocked.some((b) => b.service === 'other' && b.message === 'Wrong key.')).toBe(true);
    expect(jobFor(queue.getState(), thing('car'), 'en')?.state).toBe('making');
    expect(queue.getState().jobs.some((j) => j.state === 'failed')).toBe(false);
    const sent = calls.length;
    queue.goOn();
    expect(calls.length).toBeGreaterThan(sent);
  });

  it('can be paused, cleared and cancelled one by one', async () => {
    const { queue, calls, open, states } = setUp();
    const lines = voices(open.getState().project);
    queue.add(lines.slice(0, 6));
    queue.pause();
    calls[0].done();
    await settle();
    expect(calls).toHaveLength(3);
    expect(queue.isBusy()).toBe(true);
    queue.goOn();
    expect(calls).toHaveLength(4);
    const { key } = jobFor(queue.getState(), calls[1].item, 'en')!;
    queue.cancel(key);
    expect(calls[1].signal.aborted).toBe(true);
    expect(calls).toHaveLength(5);
    // What was stopped can be asked for again at once, and its late answer changes nothing.
    queue.add([calls[1].item]);
    calls[1].fail(new Error('Cancelled.'));
    await settle();
    expect(jobFor(queue.getState(), calls[1].item, 'en')?.state).toBe('waiting');
    queue.clearWaiting();
    expect(states()).toEqual(['making', 'making', 'making']);
  });

  it('keeps languages apart', () => {
    const { queue, calls, open } = setUp();
    const [line] = voices(open.getState().project);
    queue.add([line]);
    queue.add([line], 'ta');
    queue.add([thing('car')]);
    queue.add([thing('car')], 'ta');
    expect(calls.map((c) => c.language)).toEqual(['en', 'ta', 'en']);
  });

  it('sends nothing after closing, and offers what was left the next time', async () => {
    const project = cartoon();
    const { queue, calls, open } = setUp(project, true);
    const lines = voices(project);
    queue.add(lines.slice(0, 5));
    calls[0].done();
    await settle();
    queue.end();
    expect(calls.slice(1).every((c) => c.signal.aborted)).toBe(true);
    for (const call of calls.slice(1)) call.fail(new Error('Cancelled.'));
    await vi.advanceTimersByTimeAsync(120_000);
    expect(calls).toHaveLength(4);

    // One of them was deleted in the meantime.
    const gone = lines[4] as Extract<Item, { kind: 'voice' }>;
    const again = setUp(removeClip(open.getState().project, gone.sceneId, gone.clipId), true);
    expect(again.queue.getState()).toMatchObject({ jobs: [], left: [1, 2, 3].map((i) => ({ item: lines[i] })) });
    expect(again.calls).toHaveLength(0);
    again.queue.add([lines[1]]);
    expect(again.queue.getState().left).toHaveLength(2);
    again.queue.takeUp();
    expect(again.names()).toEqual([1, 2, 3].map((i) => nameOf(lines[i])));
    for (const call of again.calls) call.done();
    await settle();
    expect(stored.size).toBe(0);
    expect(waiting(again.queue)).toBe(0);
  });

  it('is not stopped by something odd in storage', () => {
    const project = cartoon();
    stored.set(`studio-queue/${project.id}`, '[{"item":{"kind":"song"}}]');
    expect(setUp(project, true).queue.getState().left).toEqual([]);
  });
});

describe('drawing together', () => {
  it('splits evenly, never leaving one behind', () => {
    expect([1, 2, 4, 5, 6, 8, 9].map(groupSize)).toEqual([1, 2, 4, 3, 3, 4, 3]);
  });

  it('asks for waiting drawings at once, and for a bad one again alone', async () => {
    const { queue, groups, single } = grouping();
    queue.add([thing('car'), thing('cat'), thing('cup'), thing('boat')]);
    expect(groups.map((g) => g.names)).toEqual([['car', 'cat', 'cup']]);
    expect(single.map((s) => s.name)).toEqual(['boat']);
    groups[0].done(['cat']);
    await settle();
    expect(groups).toHaveLength(1);
    expect(single.map((s) => s.name)).toEqual(['boat', 'cat']);
    expect(queue.getState().done).toBe(2);
    for (const s of single) s.done();
    await settle();
    expect(queue.getState().jobs).toEqual([]);
  });

  it('draws one with a wish on its own', () => {
    const { queue, groups, single } = grouping();
    queue.add([{ kind: 'element', elementId: 'car', wish: 'Make it red' }, thing('cat'), thing('cup')]);
    expect(single.map((s) => s.name)).toEqual(['car']);
    expect(groups.map((g) => g.names)).toEqual([['cat', 'cup']]);
  });

  it('stops the request only when nobody waits for it any more', async () => {
    const { queue, groups } = grouping();
    queue.add([thing('car'), thing('cat')]);
    const [car, cat] = queue.getState().jobs.map((j) => j.key);
    queue.cancel(car);
    expect([groups[0].signals.map((s) => s.aborted), groups[0].stop.aborted]).toEqual([[true, false], false]);
    queue.cancel(cat);
    expect(groups[0].stop.aborted).toBe(true);
    groups[0].fail(new DOMException('', 'AbortError'));
    await settle();
    expect(queue.getState().jobs).toEqual([]);
  });

  it('says for each what went wrong, and tries again one at a time', async () => {
    const { queue, groups, single } = grouping();
    queue.add([thing('car'), thing('cat')]);
    groups[0].fail(new ApiError('Cut off.', 502));
    await settle();
    expect(queue.getState().jobs.map((j) => j.state)).toEqual(['failed', 'failed']);
    queue.add([thing('car'), thing('cat')]);
    expect([groups.length, single.map((s) => s.name)]).toEqual([1, ['car', 'cat']]);
  });
});
