import { useSyncExternalStore } from 'react';
import { ApiError, saveProject } from './api';
import type { Project } from './document/schema';

export type SaveState = { kind: 'saved' } | { kind: 'saving' } | { kind: 'unsaved' } | { kind: 'error'; message: string; conflict: boolean };

export const SAVE_LABEL: Record<SaveState['kind'], string> = {
  saved: 'Saved', saving: 'Saving…', unsaved: 'Saving…', error: 'Not saved',
};

const SAVE_AFTER_MS = 600;
const RETRY_AFTER_MS = 5000;
const MAX_UNDO = 200;
/** Edits sharing a merge key within this time of each other undo as one. Drags have no limit. */
const MERGE_MS = 1500;

/** Holds the open project and writes every change to disk shortly after it happens. */
export class OpenProject {
  private state: { project: Project; save: SaveState; canUndo: boolean; canRedo: boolean };
  private past: Project[] = [];
  private future: Project[] = [];
  private lastMerge: { key: string; at: number } | null = null;
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> | null = null;
  private dirty = false;
  /** Tracked apart from the project so that saving does not count as an edit. */
  private revision: number;

  /** `persistent: false` is for throwaway projects such as the sync test. */
  constructor(project: Project, readonly persistent = true) {
    this.state = { project, save: { kind: 'saved' }, canUndo: false, canRedo: false };
    this.revision = project.revision;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = () => this.state;

  /**
   * Applies an edit as one undo step. Give a run of small edits, such as a drag
   * or typing in one box, the same `merge` key to undo them together. Every drag
   * needs its own key, starting with `drag:`.
   */
  update(change: (project: Project) => Project, merge?: string): void {
    const before = this.state.project;
    const project = change(before);
    if (project === before) return;
    const now = Date.now();
    const merged = merge !== undefined && this.lastMerge?.key === merge
      && (merge.startsWith('drag:') || now - this.lastMerge.at < MERGE_MS);
    if (!merged) this.past = [...this.past.slice(1 - MAX_UNDO), before];
    this.future = [];
    this.lastMerge = merge === undefined ? null : { key: merge, at: now };
    this.replace(project);
  }

  /** Notes something that happened and cannot be undone, such as money spent. It adds no undo step. */
  record(change: (project: Project) => Project): void {
    this.lastMerge = null;
    this.replace(change(this.state.project));
  }

  undo(): void {
    const project = this.past.pop();
    if (!project) return;
    this.future.push(this.state.project);
    this.lastMerge = null;
    this.replace(this.withSpending(project));
  }

  redo(): void {
    const project = this.future.pop();
    if (!project) return;
    this.past.push(this.state.project);
    this.lastMerge = null;
    this.replace(this.withSpending(project));
  }

  /** Undoing what AI made does not bring the money back, so the record of it stays. */
  private withSpending(project: Project): Project {
    const { spending } = this.state.project;
    return project.spending.length >= spending.length ? project : { ...project, spending };
  }

  private replace(project: Project): void {
    this.set({ project, canUndo: this.past.length > 0, canRedo: this.future.length > 0 });
    if (!this.persistent) return;
    this.dirty = true;
    if (this.state.save.kind === 'error' && this.state.save.conflict) return;
    this.set({ save: { kind: 'unsaved' } });
    this.schedule(SAVE_AFTER_MS);
  }

  /** Saves now; resolves once nothing is left to write or saving failed. */
  async flush(): Promise<void> {
    clearTimeout(this.timer);
    while (this.saving) await this.saving;
    if (!this.dirty) return;
    this.saving = this.write().finally(() => { this.saving = null; });
    await this.saving;
  }

  private schedule(ms: number): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.flush(), ms);
  }

  private async write(): Promise<void> {
    this.dirty = false;
    this.set({ save: { kind: 'saving' } });
    try {
      const { revision } = await saveProject({ ...this.state.project, revision: this.revision });
      this.revision = revision;
      this.set({ save: { kind: this.dirty ? 'unsaved' : 'saved' } });
    } catch (error) {
      this.dirty = true;
      const conflict = error instanceof ApiError && error.status === 409;
      this.set({ save: { kind: 'error', message: error instanceof Error ? error.message : String(error), conflict } });
      if (!conflict) this.schedule(RETRY_AFTER_MS);
    }
  }

  private set(next: Partial<typeof this.state>): void {
    this.state = { ...this.state, ...next };
    for (const listener of this.listeners) listener();
  }
}

export const useOpenProject = (open: OpenProject) => useSyncExternalStore(open.subscribe, open.getState);
