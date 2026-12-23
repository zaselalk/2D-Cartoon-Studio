import { useSyncExternalStore } from 'react';
import { ApiError, saveProject } from './api';
import type { Project } from './document/schema';

export type SaveState = { kind: 'saved' } | { kind: 'saving' } | { kind: 'unsaved' } | { kind: 'error'; message: string; conflict: boolean };

const SAVE_AFTER_MS = 600;
const RETRY_AFTER_MS = 5000;

/** Holds the open project and writes every change to disk shortly after it happens. */
export class OpenProject {
  private state: { project: Project; save: SaveState };
  private readonly listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  private saving: Promise<void> | null = null;
  private dirty = false;
  /** Tracked apart from the project so that saving does not count as an edit. */
  private revision: number;

  /** `persistent: false` is for throwaway projects such as the sync test. */
  constructor(project: Project, readonly persistent = true) {
    this.state = { project, save: { kind: 'saved' } };
    this.revision = project.revision;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };
  getState = () => this.state;

  update(change: (project: Project) => Project): void {
    const project = change(this.state.project);
    if (project === this.state.project) return;
    this.set({ project });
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
