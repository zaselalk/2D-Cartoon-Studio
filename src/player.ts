import { useCallback, useSyncExternalStore } from 'react';
import { FPS, layoutProject } from './document/layout';
import type { Project } from './document/schema';
import { mixSoundtrack } from './soundtrack';

/**
 * The playhead and sound. Kept outside React state so that playing redraws only
 * what follows the time, not the whole editor sixty times a second.
 */
export class Player {
  private time = 0;
  private playing = false;
  private context: AudioContext | null = null;
  private stopSound: (() => void) | null = null;
  private request = 0;
  private readonly listeners = new Set<() => void>();

  constructor(private project: Project, private readonly onError: (error: unknown) => void) {}

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getTime = () => this.time;
  isPlaying = () => this.playing;
  private get duration() { return layoutProject(this.project).duration; }

  /** Sound already playing was mixed for the old version, so an edit stops it. */
  setProject(project: Project): void {
    if (project === this.project) return;
    this.project = project;
    this.pause();
    this.moveTo(this.time);
  }

  seek(time: number): void {
    this.pause();
    this.moveTo(time);
  }

  step(frames: number): void {
    this.seek((Math.round(this.time * FPS) + frames) / FPS);
  }

  pause(): void {
    this.request += 1;
    this.stopSound?.();
    this.stopSound = null;
    if (!this.playing) return;
    this.playing = false;
    this.notify();
  }

  toggle(): void {
    if (this.playing) this.pause();
    else void this.play();
  }

  async play(): Promise<void> {
    this.pause();
    const request = ++this.request;
    const { project, duration } = this;
    const context = (this.context ??= new AudioContext());
    this.playing = true;
    this.notify();
    try {
      const [buffer] = await Promise.all([mixSoundtrack(project), context.resume()]);
      if (request !== this.request) return;
      const from = this.time >= duration - 1 / FPS ? 0 : this.time;
      const source = new AudioBufferSourceNode(context, { buffer });
      source.connect(context.destination);
      const startedAt = context.currentTime;
      source.start(startedAt, from);
      let raf = 0;
      // The picture follows the sound's clock, so the two cannot drift apart.
      const tick = () => {
        const t = from + Math.max(0, context.currentTime - startedAt - (context.outputLatency || 0));
        this.moveTo(t);
        if (t >= duration) this.pause();
        else raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      this.stopSound = () => {
        cancelAnimationFrame(raf);
        source.stop();
      };
    } catch (error) {
      if (request !== this.request) return;
      this.pause();
      this.onError(error);
    }
  }

  dispose(): void {
    this.pause();
    void this.context?.close();
    this.context = null;
  }

  private moveTo(time: number): void {
    const next = Math.min(this.duration, Math.max(0, time));
    if (next === this.time) return;
    this.time = next;
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) listener();
  }
}

/** Re-renders only when `select` gives a different value, however often the time moves. */
export function usePlayer<T extends string | number | boolean>(player: Player, select: (player: Player) => T): T {
  return useSyncExternalStore(player.subscribe, useCallback(() => select(player), [player, select]));
}
export const timeOf = (player: Player) => player.getTime();
export const playingOf = (player: Player) => player.isPlaying();
