/**
 * Every change the editor can make, as functions from one project to the next.
 * A project is never modified in place: undo, caching and rendering rely on it.
 */
import { layoutScene, lineVersion, type PlacedClip } from './layout';
import type { Asset, Character, Clip, ClipOf, Project, Scene } from './schema';
import { makeCharacter, newId } from './templates';

export const MIN_CLIP = 0.1;
const round = (v: number) => Math.round(v * 1000) / 1000;

export const findScene = (p: Project, sceneId: string) => p.scenes.find((s) => s.id === sceneId);
export const findClip = (p: Project, sceneId: string, clipId: string) =>
  findScene(p, sceneId)?.clips.find((c) => c.id === clipId);

export function updateScene(p: Project, sceneId: string, change: (scene: Scene) => Scene): Project {
  let changed = false;
  const scenes = p.scenes.map((scene) => {
    if (scene.id !== sceneId) return scene;
    const next = change(scene);
    changed ||= next !== scene;
    return next;
  });
  return changed ? { ...p, scenes } : p;
}

function updateClipIn(scene: Scene, clipId: string, change: (clip: Clip) => Clip): Scene {
  return { ...scene, clips: scene.clips.map((c) => (c.id === clipId ? change(c) : c)) };
}

export function patchClip<T extends Clip['type']>(
  p: Project, sceneId: string, clipId: string, type: T, patch: Partial<Omit<ClipOf<T>, 'id' | 'type'>>,
): Project {
  return updateScene(p, sceneId, (scene) =>
    updateClipIn(scene, clipId, (clip) => (clip.type === type ? ({ ...clip, ...patch } as Clip) : clip)));
}

// --- Scenes ------------------------------------------------------------------

export function addScene(p: Project, afterId: string, id = newId()): Project {
  const index = p.scenes.findIndex((s) => s.id === afterId);
  const previous = p.scenes[index];
  const scene: Scene = {
    id,
    title: `Scene ${p.scenes.length + 1}`,
    background: previous?.background ?? { kind: 'builtin', name: 'street' },
    // Carrying the cast over saves setting it up again in the usual case.
    cast: previous?.cast ?? [],
    clips: [],
    duration: null,
    transition: 'cut',
  };
  return { ...p, scenes: p.scenes.toSpliced(index + 1, 0, scene) };
}

export function duplicateScene(p: Project, sceneId: string, id = newId()): Project {
  const index = p.scenes.findIndex((s) => s.id === sceneId);
  if (index < 0) return p;
  const copy = { ...p.scenes[index], id, title: `${p.scenes[index].title} copy`.slice(0, 200) };
  return { ...p, scenes: p.scenes.toSpliced(index + 1, 0, copy) };
}

/** The last remaining scene stays: a cartoon always has at least one. */
export function removeScene(p: Project, sceneId: string): Project {
  return p.scenes.length > 1 && findScene(p, sceneId) ? { ...p, scenes: p.scenes.filter((s) => s.id !== sceneId) } : p;
}

export function moveScene(p: Project, sceneId: string, toIndex: number): Project {
  const from = p.scenes.findIndex((s) => s.id === sceneId);
  const to = Math.min(p.scenes.length - 1, Math.max(0, toIndex));
  if (from < 0 || from === to) return p;
  return { ...p, scenes: p.scenes.toSpliced(from, 1).toSpliced(to, 0, p.scenes[from]) };
}

// --- Clips -------------------------------------------------------------------

const placedIn = (p: Project, scene: Scene): PlacedClip[] => layoutScene(scene, p.activeLanguage).clips;

/** The scene time a clip's `at` is measured from. */
function baseOf(placed: PlacedClip[], clip: Clip, start = clip.start): number {
  const anchor = placed.find((c) => c.clip.id === start.line);
  if (anchor?.clip.type !== 'dialogue') return 0;
  return start.edge === 'end' ? anchor.end : anchor.start;
}

/**
 * The first moment from `at` on when a new clip would not share its track with
 * another: one person cannot say two lines at once.
 */
export function freeTime(p: Project, sceneId: string, like: Pick<Clip, 'type'> & { characterId?: string }, at: number): number {
  const scene = findScene(p, sceneId);
  if (!scene || like.type === 'sound') return at;
  const track = placedIn(p, scene).filter(({ clip }) =>
    clip.type === like.type && ('characterId' in clip ? clip.characterId : undefined) === like.characterId);
  // Clips come in order of their start, so one pass is enough.
  const free = track.reduce((time, { start, end }) => (start <= time + 1e-6 && end > time ? end : time), at);
  // Rounded up, so that rounding cannot bring back a sliver of overlap.
  return Math.max(0, Math.ceil(free * 1000 - 1e-6) / 1000);
}

export function addClip(p: Project, sceneId: string, clip: Clip): Project {
  return updateScene(p, sceneId, (scene) => ({ ...scene, clips: [...scene.clips, clip] }));
}

/** Moves a clip to a scene time. One tied to a line stays tied, with a new offset. */
export function moveClip(p: Project, sceneId: string, clipId: string, start: number): Project {
  return updateScene(p, sceneId, (scene) => {
    const placed = placedIn(p, scene);
    return updateClipIn(scene, clipId, (clip) => {
      const at = round(Math.max(0, start) - baseOf(placed, clip));
      return at === clip.start.at ? clip : { ...clip, start: { ...clip.start, at } };
    });
  });
}

/** Drags one end of a clip to a scene time. Lines are as long as their speech, so they do not resize. */
export function trimClip(p: Project, sceneId: string, clipId: string, edge: 'start' | 'end', time: number): Project {
  const scene = findScene(p, sceneId);
  const current = scene && placedIn(p, scene).find((c) => c.clip.id === clipId);
  if (!current || current.clip.type === 'dialogue') return p;
  const start = edge === 'start' ? Math.min(Math.max(0, time), current.end - MIN_CLIP) : current.start;
  const end = edge === 'end' ? Math.max(time, current.start + MIN_CLIP) : current.end;
  const duration = round(end - start);
  const resized = updateScene(p, sceneId, (s) => updateClipIn(s, clipId, (clip) => {
    if (clip.type === 'dialogue') return clip;
    return clip.type === 'camera' ? { ...clip, duration, ease: Math.min(clip.ease, duration) } : { ...clip, duration };
  }));
  return moveClip(resized, sceneId, clipId, start);
}

/** Whether a clip could follow a line without the two ending up waiting for each other. */
export function canFollow(scene: Scene, clipId: string, lineId: string): boolean {
  const seen = new Set([clipId]);
  let next: string | undefined = lineId;
  while (next !== undefined) {
    if (seen.has(next)) return false;
    seen.add(next);
    next = scene.clips.find((c) => c.id === next)?.start.line;
  }
  return true;
}

/** Ties a clip to a line, or to plain scene time with null, without moving it. */
export function anchorClip(
  p: Project, sceneId: string, clipId: string, line: string | null, edge: 'start' | 'end' = 'start',
): Project {
  return updateScene(p, sceneId, (scene) => {
    if (line !== null && !canFollow(scene, clipId, line)) return scene;
    const placed = placedIn(p, scene);
    const now = placed.find((c) => c.clip.id === clipId)?.start ?? 0;
    return updateClipIn(scene, clipId, (clip) => {
      const start = line === null ? { at: 0 } : { at: 0, line, edge };
      return { ...clip, start: { ...start, at: round(now - baseOf(placed, clip, start)) } };
    });
  });
}

function removeClipsWhere(p: Project, scene: Scene, gone: (clip: Clip) => boolean): Scene {
  const removed = new Set(scene.clips.filter(gone).map((c) => c.id));
  if (removed.size === 0) return scene;
  const placed = placedIn(p, scene);
  return {
    ...scene,
    clips: scene.clips.filter((c) => !removed.has(c.id)).map((clip) => {
      if (clip.start.line === undefined || !removed.has(clip.start.line)) return clip;
      // Clips tied to a deleted line stay where they were.
      return { ...clip, start: { at: round(placed.find((c) => c.clip.id === clip.id)!.start) } };
    }),
  };
}

export function removeClip(p: Project, sceneId: string, clipId: string): Project {
  return updateScene(p, sceneId, (scene) => removeClipsWhere(p, scene, (c) => c.id === clipId));
}

/** Puts a copy straight after the original. */
export function duplicateClip(p: Project, sceneId: string, clipId: string, id = newId()): Project {
  const scene = findScene(p, sceneId);
  const original = scene && placedIn(p, scene).find((c) => c.clip.id === clipId);
  if (!original) return p;
  return moveClip(addClip(p, sceneId, { ...original.clip, id }), sceneId, id, original.end);
}

export function setLineText(p: Project, sceneId: string, clipId: string, text: string): Project {
  const script = p.story?.script;
  // The script a cartoon was made from keeps up, so staging it again does not bring old words back.
  const rewritten = script && p.activeLanguage === p.languages[0] ? {
    ...p,
    story: { ...p.story!, script: { ...script, scenes: script.scenes.map((s) => ({ ...s, lines: s.lines.map((l) => (l.id === clipId ? { ...l, text } : l)) })) } },
  } : p;
  return updateScene(rewritten, sceneId, (scene) => updateClipIn(scene, clipId, (clip) => {
    if (clip.type !== 'dialogue') return clip;
    // An existing recording is kept: retyping the original words makes it current again.
    const version = { ...clip.versions[p.activeLanguage], text };
    return { ...clip, versions: { ...clip.versions, [p.activeLanguage]: version } };
  }));
}

export const isTakeStale = (clip: ClipOf<'dialogue'>, language: string): boolean => {
  const { take, text } = lineVersion(clip, language);
  return take !== undefined && take.text !== text;
};

// --- Characters --------------------------------------------------------------

const LOOKS: Partial<Character['look']>[] = [
  { skin: '#f4c9a4', hair: '#c9772b', hairStyle: 'long', top: '#3f9c8f', bottom: '#4a3b6b', build: 'slim' },
  { skin: '#8d5a3b', hair: '#1f1715', hairStyle: 'curly', top: '#5b7bd5', bottom: '#3b3f4a', build: 'stocky' },
  { skin: '#e9b48a', hair: '#7a7a80', hairStyle: 'bald', top: '#6d8f3e', bottom: '#5a4632', beard: true },
  { skin: '#c98a5e', hair: '#2a1a16', hairStyle: 'short', top: '#d95f8c', bottom: '#2f4a7a', height: 0.68 },
];

/** Horizontal range that stays in view in each shape's widest shot. */
export const STAGE_RANGE: Record<Project['shape'], [number, number]> = {
  vertical: [660, 1260],
  square: [570, 1350],
  widescreen: [100, 1820],
};

/** The roomiest spot in a scene, for someone new to stand. */
function freeSpot(p: Project, scene: Scene): number {
  const [min, max] = STAGE_RANGE[p.shape];
  const spots = Array.from({ length: 9 }, (_, i) => min + ((max - min) * i) / 8);
  const room = (x: number) => Math.min(Infinity, ...scene.cast.map((c) => Math.abs(c.x - x)));
  return scene.cast.length === 0 ? (min + max) / 2 : spots.reduce((best, x) => (room(x) > room(best) ? x : best));
}

export function addToCast(p: Project, sceneId: string, characterId: string): Project {
  return updateScene(p, sceneId, (scene) => {
    if (scene.cast.some((c) => c.characterId === characterId)) return scene;
    const x = freeSpot(p, scene);
    const [min, max] = STAGE_RANGE[p.shape];
    return { ...scene, cast: [...scene.cast, { characterId, x, facing: x > (min + max) / 2 ? 'left' : 'right' }] };
  });
}

export function addCharacter(p: Project, sceneId: string, id = newId()): Project {
  const n = p.characters.length;
  const character = { ...makeCharacter(`Character ${n + 1}`, LOOKS[n % LOOKS.length]), id };
  return addToCast({ ...p, characters: [...p.characters, character] }, sceneId, id);
}

export function updateCharacter(p: Project, id: string, change: (c: Character) => Character): Project {
  const characters = p.characters.map((c) => (c.id === id ? change(c) : c));
  const script = p.story?.script;
  if (!script) return { ...p, characters };
  const changed = characters.find((c) => c.id === id);
  return {
    ...p,
    characters,
    story: { ...p.story!, script: { ...script, characters: script.characters.map((c) => (c.id === id && changed ? { ...c, name: changed.name, look: changed.look } : c)) } },
  };
}

function withoutCharacter(p: Project, scene: Scene, id: string): Scene {
  const left = removeClipsWhere(p, scene, (c) => 'characterId' in c && c.characterId === id);
  if (left === scene && !scene.cast.some((c) => c.characterId === id)
    && !scene.clips.some((c) => c.type === 'camera' && c.target === id)) return scene;
  return {
    ...left,
    cast: left.cast.filter((c) => c.characterId !== id),
    clips: left.clips.map((c) => (c.type === 'camera' && c.target === id ? { ...c, target: undefined } : c)),
  };
}

export function removeFromCast(p: Project, sceneId: string, characterId: string): Project {
  return updateScene(p, sceneId, (scene) => withoutCharacter(p, scene, characterId));
}

export function removeCharacter(p: Project, id: string): Project {
  return {
    ...p,
    characters: p.characters.filter((c) => c.id !== id),
    scenes: p.scenes.map((scene) => withoutCharacter(p, scene, id)),
  };
}

/** The walk that has brought a character to where they are at a moment in the scene, if any. */
const latestWalk = (p: Project, scene: Scene, characterId: string, time: number) =>
  placedIn(p, scene).findLast(({ clip, start }) =>
    clip.type === 'action' && clip.action === 'walkTo' && clip.toX !== undefined
    && clip.characterId === characterId && start <= time)?.clip as ClipOf<'action'> | undefined;

/** Where a character is standing or walking to at a moment in the scene. */
export function placeOf(p: Project, sceneId: string, characterId: string, time: number): number | undefined {
  const scene = findScene(p, sceneId);
  return scene && (latestWalk(p, scene, characterId, time)?.toX ?? scene.cast.find((c) => c.characterId === characterId)?.x);
}

/** Changes the place `placeOf` reports: a walk's destination, or the starting spot before any walk. */
export function placeCharacter(p: Project, sceneId: string, characterId: string, time: number, x: number): Project {
  return updateScene(p, sceneId, (scene) => {
    const to = Math.round(Math.min(2600, Math.max(-600, x)));
    const walk = latestWalk(p, scene, characterId, time);
    if (walk) return updateClipIn(scene, walk.id, (clip) => ({ ...clip, toX: to }) as Clip);
    return { ...scene, cast: scene.cast.map((c) => (c.characterId === characterId ? { ...c, x: to } : c)) };
  });
}

/** How many lines there are to say in the active language, and how many of them have no voice. */
export function countLines(p: Project): { lines: number; silent: number } {
  let lines = 0;
  let silent = 0;
  for (const { clips } of p.scenes) {
    for (const clip of clips) {
      const version = clip.type === 'dialogue' ? clip.versions[p.activeLanguage] : undefined;
      if (!version?.text.trim()) continue;
      lines += 1;
      if (!version.take) silent += 1;
    }
  }
  return { lines, silent };
}

/** Notes what a request cost, for the running total. */
export const addSpending = (p: Project, job: string, model: string, usd: number | null): Project =>
  ({ ...p, spending: [...p.spending, { at: new Date().toISOString(), job, model, usd }] });

export const addAsset = (p: Project, asset: Asset): Project => ({ ...p, assets: [...p.assets, asset] });
