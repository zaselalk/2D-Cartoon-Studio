/**
 * Voices, paintings and drawings waiting to be made for an open cartoon. Any number can be asked
 * for at any time. A few are made side by side, and one that fails does not stop the others.
 */
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { ApiError, sendAnyway, watchProgress } from '../api';
import { PART_SLOTS } from '../document/parts';
import type { Project } from '../document/schema';
import { placesShowing } from '../document/takes';
import { newId } from '../document/templates';
import type { OpenProject } from '../projectStore';
import { heard, type Live } from './progress';
import { MOST_AT_ONCE } from './replies';
import { canShare, choiceForItem, drawTogether, isStillThere, type Item, itemKey, jobOfItem, makeItem } from './work';

export interface Job {
  key: string;
  item: Item;
  /** The language a voice was asked for in, which may not be the one on screen any more. */
  language: string;
  state: 'waiting' | 'making' | 'failed';
  /** Why it failed. */
  error?: string;
}

export interface QueueState {
  jobs: Job[];
  /** How many were finished since the queue was last empty. */
  done: number;
  paused: boolean;
  /** Services that would refuse everything now, with what they said, and when there is room again if that is known. `held` when it is the studio that keeps to a limit. */
  blocked: { service: string; message: string; until?: number; held?: string; /** The models chosen at the time. */ models?: string }[];
  /** When a service that had too many requests is asked again, in milliseconds since 1970. */
  resting: number | null;
  /** Work that was still waiting when the page was closed. Nothing is sent until the user wants it. */
  left: Pick<Job, 'key' | 'item' | 'language'>[];
  /** Requests whose answers are coming in, with what each is for. */
  live: { keys: string[]; live: Live }[];
}

type Lane = 'voice' | 'drawing' | 'painting';
const AT_ONCE: Record<Lane, number> = { voice: 3, drawing: 2, painting: 3 };
/** Browsers keep at most six connections to the studio open, and saving needs one too. */
const AT_ONCE_IN_ALL = 5;
/** How long to leave a service alone after each time in a row that it had too many requests. */
const RESTS_MS = [15_000, 30_000, 60_000, 60_000];
/** Waiting longer than this is for the user to decide. */
const LONGEST_REST_MS = 5 * 60_000;
/** Timers stand still while a computer sleeps, so the clock is looked at every so often. */
const LOOK_MS = 30_000;

const laneOf = (p: Project, item: Item): Lane => {
  const job = jobOfItem(p, item);
  return job === 'voice' ? 'voice' : job === 'drawer' ? 'drawing' : 'painting';
};
const jobKey = (item: Item, language: string) => (item.kind === 'voice' ? `${language}/${itemKey(item)}` : itemKey(item));

const leftSchema = z.array(z.object({
  item: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('voice'), sceneId: z.string(), clipId: z.string() }),
    z.object({ kind: z.literal('picture'), placeId: z.string(), wish: z.string().optional() }),
    z.object({ kind: z.literal('element'), elementId: z.string(), wish: z.string().optional() }),
    z.object({ kind: z.literal('clothes'), elementId: z.string(), slot: z.enum(['hat', 'top']) }),
    z.object({ kind: z.literal('front'), elementId: z.string(), slot: z.enum(PART_SLOTS) }),
  ]),
  language: z.string(),
}));

export type Maker = (open: OpenProject, item: Item, language: string, merge: string, signal: AbortSignal) => Promise<void>;
/** Makes several in one request, and answers with those that have to be made on their own after all. */
export type Together = typeof drawTogether;

/** How many of so many drawings go in the next request, so that the last one is not left with a single thing. */
export const groupSize = (n: number) => Math.ceil(n / Math.ceil(n / MOST_AT_ONCE));

export class Queue {
  private state: QueueState;
  private readonly listeners = new Set<() => void>();
  /** What is being made. Those with the same `request` are asked for together. */
  private readonly running = new Map<string, { stop: AbortController; lane: Lane; service: string; request: string }>();
  /** Came back unusable when it was made with others. */
  private readonly alone = new Set<string>();
  private readonly together: Together | undefined;
  /** The undo step each job belongs to: what one press asked for is undone together. */
  private readonly merges = new Map<string, string>();
  /** Services that had too many requests, and how many times in a row. */
  private readonly rests = new Map<string, { until: number; times: number; /** The models chosen when it was turned down, if the user decided to wait. */ models?: string }>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private ended = false;

  constructor(private readonly open: OpenProject, private readonly maker: Maker = makeItem, together?: Together) {
    this.together = together ?? (maker === makeItem ? drawTogether : undefined);
    this.state = { jobs: [], done: 0, paused: false, blocked: [], resting: null, left: this.readLeft(), live: [] };
  }

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getState = () => this.state;
  /** Whether leaving now would stop something. */
  isBusy = () => this.running.size > 0 || (!this.state.paused && this.state.jobs.some((j) => j.state === 'waiting' && !this.isBlocked(j.item)));

  /** Asks for things to be made. What is already waiting or being made is not asked for twice. */
  add(items: Item[], language = this.project.activeLanguage): void {
    const merge = `drag:make-${newId()}`;
    const { left } = this.state;
    let { jobs } = this.state;
    const fresh = !jobs.some((j) => j.state !== 'failed');
    const services = new Set<string>();
    for (const item of items) {
      const key = jobKey(item, language);
      if (jobs.some((j) => j.key === key && j.state !== 'failed')) continue;
      jobs = [...jobs.filter((j) => j.key !== key), { key, item, language, state: 'waiting' }];
      this.merges.set(key, merge);
      services.add(choiceForItem(this.project, item).connection);
    }
    // Asking again says that the problem may be solved.
    for (const service of services) if (this.state.blocked.some((b) => b.service === service)) this.rests.delete(service);
    this.set({
      jobs, ...(fresh ? { done: 0 } : {}),
      left: left.filter((l) => !jobs.some((j) => j.key === l.key)), blocked: this.state.blocked.filter((b) => !services.has(b.service)),
    });
    this.next();
  }

  /** Takes one out, stopping it if it is being made. */
  cancel(key: string): void {
    const running = this.running.get(key);
    this.running.delete(key);
    this.set({ jobs: this.state.jobs.filter((j) => j.key !== key) });
    running?.stop.abort();
    this.next();
  }

  retryFailed(): void {
    this.set({ jobs: this.state.jobs.map((j) => (j.state === 'failed' ? { ...j, state: 'waiting', error: undefined } : j)) });
    this.next();
  }
  forgetFailed(): void { this.set({ jobs: this.state.jobs.filter((j) => j.state !== 'failed') }); }
  clearWaiting(): void { this.set({ jobs: this.state.jobs.filter((j) => j.state !== 'waiting'), blocked: [] }); }

  /** Starts nothing new. What is being made is finished, because it is being paid for. */
  pause(): void { this.set({ paused: true }); }
  goOn(): void {
    this.rests.clear();
    this.set({ paused: false, blocked: [] });
    this.next();
  }

  /** Leaves the services that are full alone until they have room again, and then goes on. */
  waitForRoom(): void {
    for (const { service, until, models } of this.state.blocked) if (until !== undefined) this.rests.set(service, { until, times: 0, models });
    this.set({ blocked: this.state.blocked.filter((b) => b.until === undefined) });
    this.next();
  }
  /** For accounts that have no limit after all. */
  async sendAnyway(): Promise<void> {
    await Promise.all(this.state.blocked.map(({ held }) => held && sendAnyway(held).catch(() => {})));
    this.goOn();
  }

  /** Goes on with what was waiting when the page was closed. */
  takeUp(): void {
    const { left } = this.state;
    this.set({ left: [] });
    for (const language of new Set(left.map((l) => l.language))) this.add(left.filter((l) => l.language === language).map((l) => l.item), language);
  }
  forgetLeft(): void { this.set({ left: [] }); }

  /** For when the cartoon is closed. What was not finished is offered the next time. */
  end(): void {
    this.ended = true;
    clearTimeout(this.timer);
    for (const { stop } of this.running.values()) stop.abort();
  }

  private get project(): Project { return this.open.getState().project; }
  private get models(): string { return JSON.stringify(this.project.ai ?? null); }
  private isBlocked(item: Item): boolean {
    const { connection } = choiceForItem(this.project, item);
    return this.state.blocked.some((b) => b.service === connection);
  }

  /** Starts whatever can be started now. */
  private next(): void {
    if (this.ended || this.state.paused) return;
    // What waited for a free model must not go to one that costs something without being asked.
    if (this.state.jobs.some((j) => j.state === 'waiting') && [...this.rests.values()].some((r) => r.models !== undefined && r.models !== this.models)) {
      this.rests.clear();
      return this.set({ paused: true, resting: null });
    }
    const p = this.project;
    const now = Date.now();
    const starting = new Map<string, Job[]>();
    const started = new Set<Job>();
    /** Backgrounds still to come. Things seen in them wait, to be painted to match. */
    const places = new Set(this.state.jobs.flatMap(({ item, state }) => (item.kind === 'picture' && state !== 'failed' && !this.isBlocked(item) ? [item.placeId] : [])));
    for (const job of this.state.jobs) {
      if (job.state !== 'waiting' || started.has(job)) continue;
      const { item, key } = job;
      const [lane, service] = [laneOf(p, item), choiceForItem(p, item).connection];
      if (this.isBlocked(item)) continue;
      const others = [...new Map([...this.running.values()].map((r) => [r.request, r])).values()];
      if (others.length >= AT_ONCE_IN_ALL) break;
      if (others.filter((r) => r.lane === lane).length >= AT_ONCE[lane]) continue;
      const rest = this.rests.get(service);
      // After too many requests, one goes ahead to see whether there is room again.
      if (rest && (rest.until > now || others.some((r) => r.service === service))) continue;
      if (lane === 'painting' && item.kind === 'element' && placesShowing(p, item.elementId).some((id) => places.has(id))) continue;
      const group = [job, ...this.companions(p, job, started)];
      for (const x of group) {
        this.running.set(x.key, { stop: new AbortController(), lane, service, request: key });
        started.add(x);
      }
      starting.set(key, group);
    }
    if (started.size > 0) this.set({ jobs: this.state.jobs.map((j) => (started.has(j) ? { ...j, state: 'making' } : j)) });
    for (const group of starting.values()) void (group.length > 1 ? this.runTogether(group) : this.run(group[0]));
    this.wakeLater(now);
  }

  /** Other drawings to ask for in the same request. Those seen in the same place come first. */
  private companions(p: Project, job: Job, started: ReadonlySet<Job>): Job[] {
    if (!this.together || this.alone.has(job.key) || !canShare(p, job.item)) return [];
    const placesOf = ({ item }: Job) => (item.kind === 'element' ? placesShowing(p, item.elementId) : []);
    const [here, choice] = [placesOf(job), JSON.stringify(choiceForItem(p, job.item))];
    const others = this.state.jobs.filter((j) => j !== job && j.state === 'waiting' && !started.has(j) && !this.alone.has(j.key) && canShare(p, j.item) && JSON.stringify(choiceForItem(p, j.item)) === choice);
    const near = (j: Job) => (placesOf(j).some((id) => here.includes(id)) ? 0 : 1);
    return others.toSorted((a, b) => near(a) - near(b)).slice(0, groupSize(others.length + 1) - 1);
  }

  private wakeLater(now: number): void {
    clearTimeout(this.timer);
    const untils = [...this.rests.values()].map((r) => r.until).filter((t) => t > now);
    const resting = untils.length > 0 && this.state.jobs.some((j) => j.state === 'waiting') ? Math.min(...untils) : null;
    if (resting !== null) this.timer = setTimeout(() => this.next(), Math.min(resting - now + 5, LOOK_MS));
    if (resting !== this.state.resting) this.set({ resting });
  }

  /** Follows an answer as it comes, for as long as anything it is for is still wanted. */
  private watch(keys: string[], signal: AbortSignal): void {
    const since = Date.now();
    watchProgress(signal, (progress) => {
      if (this.ended || !this.state.jobs.some((j) => j.state === 'making' && keys.includes(j.key))) return;
      const before = this.state.live.find((l) => l.keys === keys);
      this.set({ live: [...this.state.live.filter((l) => l !== before), { keys, live: heard(before?.live, since, progress) }].sort((a, b) => a.live.since - b.live.since) });
    });
  }

  private async run({ key, item, language }: Job): Promise<void> {
    const mine = this.running.get(key)!;
    this.watch([key], mine.stop.signal);
    let failure: { reason?: unknown } | undefined;
    try {
      // The words are read now rather than when it was asked for, so changes made since count.
      await this.maker(this.open, item, language, this.merges.get(key)!, mine.stop.signal);
    } catch (reason) {
      failure = { reason };
    }
    // Taken out in the meantime, or the cartoon was closed.
    if (this.ended || this.running.get(key) !== mine) return;
    this.running.delete(key);
    if (failure) this.failed(key, mine.service, failure.reason);
    else {
      // One that was sent before the service had enough says nothing about now.
      if ((this.rests.get(mine.service)?.until ?? 0) <= Date.now()) this.rests.delete(mine.service);
      this.alone.delete(key);
      this.set({ jobs: this.state.jobs.filter((j) => j.key !== key), done: this.state.done + 1 });
    }
    this.next();
  }

  private async runTogether(group: Job[]): Promise<void> {
    const mine = group.map((j) => ({ ...j, ...this.running.get(j.key)! }));
    const stop = new AbortController();
    // Taking one out leaves the others to be made.
    for (const { stop: one } of mine) one.signal.addEventListener('abort', () => { if (mine.every((x) => x.stop.signal.aborted)) stop.abort(); });
    this.watch(mine.map((j) => j.key), stop.signal);
    let again: Item[] = [];
    let failure: { reason?: unknown } | undefined;
    try {
      again = await this.together!(this.open, mine.map(({ key, item, stop: one }) => ({ item, merge: this.merges.get(key)!, signal: one.signal })), stop.signal);
    } catch (reason) {
      failure = { reason };
    }
    if (this.ended) return;
    for (const { key, item, service, stop: one } of mine) {
      if (this.running.get(key)?.stop !== one) continue;
      this.running.delete(key);
      if (failure) {
        // Too much for one answer, perhaps. Trying again asks for one at a time.
        if (!(failure.reason instanceof ApiError && failure.reason.reason)) this.alone.add(key);
        this.failed(key, service, failure.reason);
      } else if (again.includes(item)) {
        this.alone.add(key);
        this.set({ jobs: this.state.jobs.map((j) => (j.key === key ? { ...j, state: 'waiting' } : j)) });
      } else this.set({ jobs: this.state.jobs.filter((j) => j.key !== key), done: this.state.done + 1 });
    }
    if (!failure && (this.rests.get(mine[0].service)?.until ?? 0) <= Date.now()) this.rests.delete(mine[0].service);
    this.next();
  }

  private failed(key: string, service: string, error: unknown): void {
    const message = error instanceof Error ? error.message : String(error);
    const { reason, waitMs = 0, held } = error instanceof ApiError ? error : {};
    const change = (to: Partial<Job>) => this.state.jobs.map((j) => (j.key === key ? { ...j, ...to } : j));
    if (!reason) return this.set({ jobs: change({ state: 'failed', error: message }) });
    // The others would go the same way, so this one waits with them.
    const jobs = change({ state: 'waiting' });
    if (reason === 'limited' && waitMs <= LONGEST_REST_MS) {
      const now = Date.now();
      const rest = this.rests.get(service);
      const times = rest && rest.until > now ? rest.times : (rest?.times ?? 0) + 1;
      if (times <= RESTS_MS.length) {
        this.rests.set(service, { times, until: Math.max(rest?.until ?? 0, now + Math.max(waitMs, RESTS_MS[times - 1])) });
        return this.set({ jobs });
      }
    }
    this.rests.delete(service);
    this.set({ jobs, blocked: [...this.state.blocked.filter((b) => b.service !== service), { service, message, held, ...(reason === 'limited' && waitMs > 0 ? { until: Date.now() + waitMs, models: this.models } : {}) }] });
  }

  private set(change: Partial<QueueState>): void {
    this.state = { ...this.state, ...change };
    if (change.jobs && this.state.live.length > 0) {
      const making = new Set(change.jobs.filter((j) => j.state === 'making').map((j) => j.key));
      this.state.live = this.state.live.filter((l) => l.keys.some((key) => making.has(key)));
    }
    if (change.jobs || change.left) this.writeLeft();
    this.listeners.forEach((l) => l());
  }

  private get storageKey(): string { return `studio-queue/${this.project.id}`; }

  private readLeft(): QueueState['left'] {
    if (!this.open.persistent) return [];
    try {
      const p = this.project;
      return leftSchema.parse(JSON.parse(localStorage.getItem(this.storageKey) ?? '[]')).filter(({ item, language }) => isStillThere(p, item, language))
        .map(({ item, language }) => ({ key: jobKey(item, language), item, language }));
    } catch {
      return [];
    }
  }

  private writeLeft(): void {
    if (!this.open.persistent || this.ended) return;
    const list = [...this.state.left, ...this.state.jobs.filter((j) => j.state !== 'failed')].map(({ item, language }) => ({ item, language }));
    try {
      if (list.length > 0) localStorage.setItem(this.storageKey, JSON.stringify(list));
      else localStorage.removeItem(this.storageKey);
    } catch {
      // Without room to store it, it still lasts as long as the page.
    }
  }
}

const all = new WeakMap<OpenProject, Queue>();
export function queueOf(open: OpenProject): Queue {
  let queue = all.get(open);
  if (!queue) all.set(open, queue = new Queue(open));
  return queue;
}

export function useQueue(open: OpenProject): QueueState {
  const queue = queueOf(open);
  return useSyncExternalStore(queue.subscribe, queue.getState);
}

/** What is happening to an item, in the language on screen. */
export const jobFor = ({ jobs }: QueueState, item: Item, language: string): Job | undefined => {
  const key = jobKey(item, language);
  return jobs.find((j) => j.key === key);
};
/** Leaves out what has been asked for already. */
export const notAskedFor = (state: QueueState, items: Item[], language: string): Item[] =>
  items.filter((item) => { const job = jobFor(state, item, language); return !job || job.state === 'failed'; });

export const make = (open: OpenProject, items: Item[]): void => queueOf(open).add(items);
