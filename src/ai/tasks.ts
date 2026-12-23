/**
 * AI work in progress for an open cartoon. It lives outside the screens, so
 * looking at something else does not throw away an answer that is being paid for.
 */
import { useSyncExternalStore } from 'react';
import type { OpenProject } from '../projectStore';

export interface Task { running: boolean; done: number; total: number; error: string }

export class Tasks {
  private readonly tasks = new Map<string, Task>();
  private readonly stops = new Map<string, AbortController>();
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  get = (key: string): Task | undefined => this.tasks.get(key);
  anyRunning = (): boolean => this.stops.size > 0;

  private set(key: string, task: Task | undefined): void {
    if (task) this.tasks.set(key, task);
    else this.tasks.delete(key);
    this.listeners.forEach((l) => l());
  }

  /** Resolves to whether the work was finished. Asking again while it runs does nothing. */
  async run(key: string, work: (signal: AbortSignal, step: () => void) => Promise<void>, total = 1): Promise<boolean> {
    if (this.stops.has(key)) return false;
    const stop = new AbortController();
    this.stops.set(key, stop);
    let done = 0;
    this.set(key, { running: true, done, total, error: '' });
    let error = '';
    try {
      await work(stop.signal, () => {
        done += 1;
        if (!stop.signal.aborted) this.set(key, { running: true, done, total, error: '' });
      });
    } catch (reason) {
      error = stop.signal.aborted ? '' : reason instanceof Error ? reason.message : String(reason);
    }
    // After Cancel, something newer may already be running under this key.
    if (this.stops.get(key) !== stop) return false;
    this.stops.delete(key);
    this.set(key, error ? { running: false, done, total, error } : undefined);
    return !error;
  }

  cancel(key: string): void {
    this.stops.get(key)?.abort();
    this.stops.delete(key);
    this.set(key, undefined);
  }

  cancelAll(): void {
    for (const key of [...this.stops.keys()]) this.cancel(key);
  }
}

const all = new WeakMap<OpenProject, Tasks>();
export function tasksOf(open: OpenProject): Tasks {
  let tasks = all.get(open);
  if (!tasks) all.set(open, tasks = new Tasks());
  return tasks;
}

export function useTask(open: OpenProject, key: string): Task | undefined {
  const tasks = tasksOf(open);
  return useSyncExternalStore(tasks.subscribe, () => tasks.get(key));
}
