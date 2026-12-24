/** Turns the project's relative clip timing into real seconds. */
import type { Clip, ClipOf, Project, Scene } from './schema';

export const FPS = 30;
/** Breathing room after the last clip when a scene has no fixed length. */
const TAIL = 0.6;
const MIN_SCENE = 2;

export interface PlacedClip<C extends Clip = Clip> {
  clip: C;
  /** Seconds from the start of the scene. */
  start: number;
  duration: number;
  end: number;
}

export interface PlacedScene {
  scene: Scene;
  /** Seconds from the start of the cartoon. */
  start: number;
  duration: number;
  clips: PlacedClip[];
}

export interface Layout {
  scenes: PlacedScene[];
  duration: number;
  frameCount: number;
}

/** Speaking time guess for a line that has not been voiced yet. */
export function estimateSpeech(text: string): number {
  // Scripts written without spaces pack far more speech into each character.
  const dense = (text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]/gu) ?? []).length;
  const other = [...text.trim()].length - dense;
  return Math.max(0.8, 0.3 + dense / 4.5 + other / 14);
}

/** The line in the active language, falling back to any language that has text. */
export function lineVersion(clip: ClipOf<'dialogue'>, language: string) {
  return clip.versions[language] ?? Object.values(clip.versions)[0] ?? { text: '' };
}

export function clipDuration(clip: Clip, language: string): number {
  if (clip.type !== 'dialogue') return clip.duration;
  const version = lineVersion(clip, language);
  return version.take?.duration ?? estimateSpeech(version.text);
}

export function layoutScene(scene: Scene, language: string): { clips: PlacedClip[]; duration: number } {
  const byId = new Map(scene.clips.map((clip) => [clip.id, clip]));
  const starts = new Map<string, number>();
  const resolving = new Set<string>();

  const startOf = (clip: Clip): number => {
    const known = starts.get(clip.id);
    if (known !== undefined) return known;
    const { at, line, edge } = clip.start;
    const anchor = line === undefined ? undefined : byId.get(line);
    let start = at;
    // A missing or circular anchor falls back to plain scene time rather than failing.
    if (anchor?.type === 'dialogue' && !resolving.has(anchor.id) && anchor.id !== clip.id) {
      resolving.add(clip.id);
      start = startOf(anchor) + (edge === 'end' ? clipDuration(anchor, language) : 0) + at;
      resolving.delete(clip.id);
    }
    start = Math.max(0, start);
    starts.set(clip.id, start);
    return start;
  };

  const clips = scene.clips
    .map((clip): PlacedClip => {
      const start = startOf(clip);
      const last = clip.type === 'show' ? byId.get(clip.until?.line ?? '') : undefined;
      const left = last ? startOf(last) - start : 0;
      const duration = left > 0.1 ? left : clipDuration(clip, language);
      return { clip, start, duration, end: start + duration };
    })
    .sort((a, b) => a.start - b.start);
  /** What stays until the scene ends cannot also decide when that is. */
  const stays = ({ clip }: PlacedClip) => clip.type === 'show' && !!clip.until && clip.until.line === undefined;
  const wanted = scene.duration ?? Math.max(MIN_SCENE, ...clips.map((c) => (stays(c) ? c.start + 0.5 : c.end) + TAIL));
  const duration = Math.max(1, Math.round(wanted * FPS)) / FPS;
  return { clips: clips.map((c) => (stays(c) && duration > c.start ? { ...c, duration: duration - c.start, end: duration } : c)), duration };
}

const cache = new WeakMap<Project, Layout>();

/** Projects are never modified in place, so each one needs laying out only once. */
export function layoutProject(project: Project): Layout {
  const cached = cache.get(project);
  if (cached) return cached;
  let frames = 0;
  const scenes = project.scenes.map((scene): PlacedScene => {
    const { clips, duration } = layoutScene(scene, project.activeLanguage);
    const placed = { scene, start: frames / FPS, duration, clips };
    frames += Math.round(duration * FPS);
    return placed;
  });
  const layout = { scenes, duration: frames / FPS, frameCount: frames };
  cache.set(project, layout);
  return layout;
}

export function sceneAt(layout: Layout, t: number): PlacedScene {
  // The nudge keeps a frame that lands exactly on a cut in the new scene despite rounding.
  return layout.scenes.findLast((s) => s.start <= t + 1e-6) ?? layout.scenes[0];
}
