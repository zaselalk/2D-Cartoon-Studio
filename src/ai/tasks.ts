/**
 * AI work in progress for an open cartoon. It lives outside the screens, so
 * looking at something else does not throw away an answer that is being paid for.
 */
import { useSyncExternalStore } from 'react';
import { ApiError, sendAnyway, watchProgress } from '../api';
import type { OpenProject } from '../projectStore';
import { heard, type Live } from './progress';

export interface Task { running: boolean; done: number; total: number; error: string; /** When its present request was sent. */ since: number; live?: Live; /** Set when it can be sent later. */ wait?: Wait }
/** `held` is the connection whose limit the studio kept to. Once `chosen`, it is sent by itself when the time comes. */
export interface Wait { until: number; held?: string; chosen: boolean; /** The models chosen when it was turned down. */ models: string }

/** For a service that has too many requests and does not say when it has room again. */
const USUAL_WAIT_MS = 60_000;
/** Timers stand still while a computer sleeps, so the clock is looked at every so often. */
const LOOK_MS = 30_000;

export class Tasks {
  private readonly tasks = new Map<string, Task>();
  private readonly stops = new Map<string, AbortController>();
  /** `models` tells which models are chosen now. Work that waited for a free one must not go to one that costs something. */
  constructor(private readonly models: () => string = () => '') {}

  /** Work that can be sent later, and what to call once that is decided. */
  private readonly later = new Map<string, { decide: (go: boolean) => void; timer?: ReturnType<typeof setTimeout> }>();
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  get = (key: string): Task | undefined => this.tasks.get(key);
  anyRunning = (): boolean => this.stops.size > 0 || [...this.tasks.values()].some((t) => t.wait?.chosen);

  private set(key: string, task: Task | undefined): void {
    if (task) this.tasks.set(key, task);
    else this.tasks.delete(key);
    this.listeners.forEach((l) => l());
  }

  /** Resolves to whether the work was finished. Asking again while it runs does nothing, and while it waits takes its place. */
  async run(key: string, work: (signal: AbortSignal, step: () => void) => Promise<void>, total = 1): Promise<boolean> {
    if (this.stops.has(key)) return false;
    this.decide(key, false);
    for (;;) {
      const finished = await this.attempt(key, work, total);
      if (finished !== undefined) return finished;
      if (!await new Promise<boolean>((decide) => { this.later.set(key, { decide }); })) return false;
    }
  }

  private decide(key: string, go: boolean): void {
    const later = this.later.get(key);
    this.later.delete(key);
    clearTimeout(later?.timer);
    later?.decide(go);
  }

  /** Sends it again by itself once there is room. */
  waitFor(key: string): void {
    const [task, later] = [this.tasks.get(key), this.later.get(key)];
    if (!task?.wait || !later) return;
    const { until } = task.wait;
    const look = () => {
      const rest = until - Date.now();
      if (this.changed(key)) return;
      if (rest <= 0) this.decide(key, true);
      else later.timer = setTimeout(look, Math.min(rest, LOOK_MS));
    };
    this.set(key, { ...task, error: '', wait: { ...task.wait, chosen: true } });
    look();
  }

  /** Gives up what waits when its models are not the same any more, and says so. */
  private changed(key: string): boolean {
    const task = this.tasks.get(key);
    if (!task?.wait || task.wait.models === this.models()) return false;
    this.decide(key, false);
    this.set(key, { ...task, error: 'The models were changed while this waited, so it was not sent. Ask again to send it.', wait: undefined });
    return true;
  }

  /** For accounts that have no limit after all. */
  async sendAnyway(key: string): Promise<void> {
    if (this.changed(key)) return;
    const held = this.tasks.get(key)?.wait?.held;
    if (held) await sendAnyway(held).catch(() => {});
    this.decide(key, true);
  }

  /** Undefined when it was turned down for now and could be sent later. */
  private async attempt(key: string, work: (signal: AbortSignal, step: () => void) => Promise<void>, total: number): Promise<boolean | undefined> {
    const stop = new AbortController();
    this.stops.set(key, stop);
    let done = 0;
    let since = Date.now();
    this.set(key, { running: true, done, total, error: '', since });
    watchProgress(stop.signal, (progress) => {
      if (this.stops.get(key) === stop) this.set(key, { running: true, done, total, error: '', since, live: heard(this.tasks.get(key)?.live, since, progress) });
    });
    let error = '';
    let wait: Wait | undefined;
    const models = this.models();
    try {
      await work(stop.signal, () => {
        done += 1;
        since = Date.now();
        if (!stop.signal.aborted) this.set(key, { running: true, done, total, error: '', since });
      });
    } catch (reason) {
      error = stop.signal.aborted ? '' : reason instanceof Error ? reason.message : String(reason);
      if (error && reason instanceof ApiError && reason.reason === 'limited') wait = { until: Date.now() + (reason.waitMs ?? USUAL_WAIT_MS), held: reason.held, chosen: false, models };
    }
    // After Cancel, something newer may already be running under this key.
    if (this.stops.get(key) !== stop) return false;
    this.stops.delete(key);
    this.set(key, error ? { running: false, done, total, error, since, wait } : undefined);
    return wait ? undefined : !error;
  }

  cancel(key: string): void {
    this.stops.get(key)?.abort();
    this.stops.delete(key);
    this.decide(key, false);
    this.set(key, undefined);
  }

  cancelAll(): void {
    for (const key of [...this.stops.keys(), ...this.later.keys()]) this.cancel(key);
  }
}

const all = new WeakMap<OpenProject, Tasks>();
export function tasksOf(open: OpenProject): Tasks {
  let tasks = all.get(open);
  if (!tasks) all.set(open, tasks = new Tasks(() => JSON.stringify(open.getState().project.ai ?? null)));
  return tasks;
}

export function useTask(open: OpenProject, key: string): Task | undefined {
  const tasks = tasksOf(open);
  return useSyncExternalStore(tasks.subscribe, () => tasks.get(key));
}
