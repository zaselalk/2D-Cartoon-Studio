/**
 * Every change the editor can make, as functions from one project to the next.
 * A project is never modified in place: undo, caching and rendering rely on it.
 */
import type { Drawing } from './drawing';
import { layoutScene, lineVersion, type PlacedClip } from './layout';
import { elementsOf, findElement, isSpeaker, isStaged, KINDS } from '../elements';
import type {
  AiChoice, Asset, Character, Clip, ClipOf, Element, ElementKind, ElementOf, Piece, Placed, Project, Scene,
} from './schema';
import { makeElement, newId } from './templates';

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
    placeId: previous?.placeId ?? elementsOf(p, 'place')[0].id,
    ...(previous?.pieces ? { pieces: previous.pieces } : {}),
    // Carrying the characters over saves placing them again in the usual case. Dates and pictures belong to one moment.
    placed: previous?.placed.filter((c) => findElement(p, c.elementId)?.kind === 'character') ?? [],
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
export function freeTime(p: Project, sceneId: string, like: Pick<Clip, 'type'> & { elementId?: string }, at: number): number {
  const scene = findScene(p, sceneId);
  if (!scene || like.type === 'sound') return at;
  const track = placedIn(p, scene).filter(({ clip }) =>
    clip.type === like.type && ('elementId' in clip ? clip.elementId : undefined) === like.elementId);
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

// --- Elements --------------------------------------------------------------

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
  const people = scene.placed.filter((c) => findElement(p, c.elementId)?.kind === 'character');
  const spots = Array.from({ length: 9 }, (_, i) => min + ((max - min) * i) / 8);
  const room = (x: number) => Math.min(Infinity, ...people.map((c) => Math.abs(c.x - x)));
  return people.length === 0 ? (min + max) / 2 : spots.reduce((best, x) => (room(x) > room(best) ? x : best));
}

/** Brings an element into a scene. Those that are only heard, or are a background, are never placed. */
export function addToScene(p: Project, sceneId: string, elementId: string): Project {
  const element = findElement(p, elementId);
  if (!element || !isStaged(element)) return p;
  return updateScene(p, sceneId, (scene) => {
    if (scene.placed.some((c) => c.elementId === elementId)) return scene;
    const [min, max] = STAGE_RANGE[p.shape];
    const middle = (min + max) / 2;
    if (element.kind !== 'character') return { ...scene, placed: [...scene.placed, { elementId, x: middle, facing: 'right' }] };
    const x = freeSpot(p, scene);
    return { ...scene, placed: [...scene.placed, { elementId, x, facing: x > middle ? 'left' : 'right' }] };
  });
}

/** Adds a new element of a kind, and puts it in the scene if it is something to look at. */
export function addElement(p: Project, sceneId: string, kind: ElementKind, id = newId()): Project {
  const n = elementsOf(p, kind).length;
  const label = KINDS[kind].label;
  const made = makeElement(kind, kind === 'narrator' && n === 0 ? label : `${label} ${n + 1}`, p.activeLanguage);
  const element = made.kind === 'character' ? { ...made, id, look: { ...made.look, ...LOOKS[n % LOOKS.length] } } : { ...made, id };
  return addToScene({ ...p, elements: [...p.elements, element] }, sceneId, id);
}

export function updateElement<K extends ElementKind>(p: Project, id: string, kind: K, change: (e: ElementOf<K>) => ElementOf<K>): Project {
  const before = p.elements.find((e): e is ElementOf<K> => e.id === id && e.kind === kind);
  if (!before) return p;
  const after: Element = change(before);
  if (after === before) return p;
  const next = { ...p, elements: p.elements.map((e) => (e === before ? after : e)) };
  const script = p.story?.script;
  if (after.kind !== 'character' || !script) return next;
  // The script a cartoon was made from keeps up, as it does with rewritten lines.
  return {
    ...next,
    story: { ...p.story!, script: { ...script, characters: script.characters.map((c) => (c.id === id ? { ...c, name: after.name, look: after.look } : c)) } },
  };
}

/** What every kind has, so that it can be changed without knowing which it is. */
export const describeElement = (p: Project, id: string, change: { name?: string; about?: string }): Project => {
  const element = findElement(p, id);
  return element ? updateElement(p, id, element.kind, (e) => ({ ...e, ...change })) : p;
};

/**
 * Shows a drawing in place of whatever the thing had. A changed drawing keeps its
 * scale, so a car that gets a roof rack grows taller instead of shrinking to fit.
 */
export const keepDrawing = (p: Project, id: string, drawing: Drawing, changed: boolean): Project =>
  updateElement(p, id, 'thing', ({ assetId: _, ...e }) => {
    const grow = changed && e.drawing ? drawing.view.height / e.drawing.view.height : 1;
    return { ...e, drawing, height: +Math.min(20, Math.max(0.02, e.height * grow)).toFixed(4) };
  });

export function setVoice(p: Project, id: string, voice: AiChoice | undefined): Project {
  const element = findElement(p, id);
  if (!element || !isSpeaker(element)) return p;
  return updateElement(p, id, element.kind, ({ voice: _, ...rest }) => (voice ? { ...rest, voice } : rest) as typeof element);
}

function withoutElement(p: Project, scene: Scene, id: string): Scene {
  const left = removeClipsWhere(p, scene, (c) => 'elementId' in c && c.elementId === id);
  if (left === scene && !scene.placed.some((c) => c.elementId === id)
    && !scene.clips.some((c) => c.type === 'camera' && c.target === id)) return scene;
  return {
    ...left,
    placed: left.placed.filter((c) => c.elementId !== id),
    clips: left.clips.map((c) => (c.type === 'camera' && c.target === id ? { ...c, target: undefined } : c)),
  };
}

export function removeFromScene(p: Project, sceneId: string, elementId: string): Project {
  return updateScene(p, sceneId, (scene) => withoutElement(p, scene, elementId));
}

/** Scenes an element is seen or heard in, or is the background of. */
export const scenesWith = (p: Project, id: string): Scene[] => {
  const isPiece = new Set(elementsOf(p, 'place').filter((e) => e.pieces.some((x) => x.elementId === id)).map((e) => e.id));
  return p.scenes.filter((s) => s.placeId === id || isPiece.has(s.placeId) || s.placed.some((c) => c.elementId === id)
    || s.clips.some((c) => 'elementId' in c && c.elementId === id));
};

/** Deletes an element everywhere. A place that is still some scene's background stays, since every scene needs one. */
export function removeElement(p: Project, id: string): Project {
  if (p.scenes.some((s) => s.placeId === id)) return p;
  return {
    ...p,
    elements: p.elements.filter((e) => e.id !== id).map((e) => (
      e.kind === 'place' && e.pieces.some((x) => x.elementId === id) ? { ...e, pieces: e.pieces.filter((x) => x.elementId !== id) } : e)),
    scenes: p.scenes.map((scene) => withoutElement(p, scene, id)),
  };
}

// --- Where things are --------------------------------------------------------

export interface Position { x: number; /** Height above the ground. */ y: number }

/** The clip that has brought an element to where it is along one direction, if any. */
const latestMove = (p: Project, scene: Scene, elementId: string, time: number, axis: 'x' | 'y') =>
  placedIn(p, scene).findLast(({ clip, start }) => {
    if (start > time || !('elementId' in clip) || clip.elementId !== elementId) return false;
    if (clip.type === 'move') return (axis === 'x' ? clip.toX : clip.toY) !== undefined;
    return axis === 'x' && clip.type === 'action' && clip.action === 'walkTo' && clip.toX !== undefined;
  })?.clip as ClipOf<'action'> | ClipOf<'move'> | undefined;

/** Where an element is, or is on its way to, at a moment in the scene. */
export function positionAt(p: Project, sceneId: string, elementId: string, time: number): Position | undefined {
  const scene = findScene(p, sceneId);
  const entry = scene?.placed.find((c) => c.elementId === elementId);
  if (!scene || !entry) return undefined;
  const lifted = latestMove(p, scene, elementId, time, 'y');
  return {
    x: latestMove(p, scene, elementId, time, 'x')?.toX ?? entry.x,
    y: (lifted?.type === 'move' ? lifted.toY : undefined) ?? entry.y ?? 0,
  };
}

const WORLD = { x: [-600, 2600], y: [-600, 1500] } as const;
const within = (v: number, [min, max]: readonly [number, number]) => Math.round(Math.min(max, Math.max(min, v)));

/** Changes the position `positionAt` reports: where a clip ends up, or the starting spot before any. */
export function setPosition(p: Project, sceneId: string, elementId: string, time: number, to: Partial<Position>): Project {
  return updateScene(p, sceneId, (scene) => (['x', 'y'] as const).reduce((next, axis) => {
    if (to[axis] === undefined) return next;
    const value = within(to[axis], WORLD[axis]);
    const by = latestMove(p, scene, elementId, time, axis);
    if (by) return updateClipIn(next, by.id, (clip) => ({ ...clip, [axis === 'x' ? 'toX' : 'toY']: value }) as Clip);
    return { ...next, placed: next.placed.map((c) => (c.elementId === elementId ? { ...c, [axis]: value } : c)) };
  }, scene));
}

export const updatePlaced = (p: Project, sceneId: string, elementId: string, change: Partial<Placed>): Project =>
  updateScene(p, sceneId, (s) => ({ ...s, placed: s.placed.map((c) => (c.elementId === elementId ? { ...c, ...change } : c)) }));

// --- Places built from things ------------------------------------------------

export function addPiece(p: Project, placeId: string, elementId: string, id = newId()): Project {
  const x = (STAGE_RANGE[p.shape][0] + STAGE_RANGE[p.shape][1]) / 2;
  return updateElement(p, placeId, 'place', (e) => ({ ...e, pieces: [...e.pieces, { id, elementId, x, y: 0, scale: 1, flip: false, depth: 0.3 }] }));
}

/** Makes a new thing for a place, and puts it there without placing it in any scene. */
export function addNewPiece(p: Project, placeId: string, change: Partial<ElementOf<'thing'>> = {}, pieceId = newId()): Project {
  const element = makeElement('thing', `Thing ${elementsOf(p, 'thing').length + 1}`, p.activeLanguage);
  const made = { ...p, elements: [...p.elements, { ...element, height: 1, ...change } as Element] };
  return addPiece(made, placeId, element.id, pieceId);
}

export const updatePiece = (p: Project, placeId: string, pieceId: string, change: Partial<Piece>): Project =>
  updateElement(p, placeId, 'place', (e) => ({ ...e, pieces: e.pieces.map((x) => (x.id === pieceId ? { ...x, ...change } : x)) }));

export function removePiece(p: Project, placeId: string, pieceId: string): Project {
  const next = updateElement(p, placeId, 'place', (e) => ({ ...e, pieces: e.pieces.filter((x) => x.id !== pieceId) }));
  return next.scenes.filter((s) => s.pieces?.[pieceId]).reduce((x, s) => changePieceHere(x, s.id, pieceId, null), next);
}

export const movePiece = (p: Project, placeId: string, pieceId: string, to: Position): Project =>
  updatePiece(p, placeId, pieceId, { x: within(to.x, WORLD.x), y: within(to.y, WORLD.y) });

/** Gives a scene another background. What it changed about the old one's pieces no longer means anything. */
export const setPlace = (p: Project, sceneId: string, placeId: string): Project =>
  updateScene(p, sceneId, ({ pieces: _, ...scene }) => ({ ...scene, placeId }));

/** Changes a piece in one scene only. Null brings back how it is in the place. */
export function changePieceHere(p: Project, sceneId: string, pieceId: string, change: NonNullable<Scene['pieces']>[string] | null): Project {
  return updateScene(p, sceneId, ({ pieces = {}, ...scene }) => {
    const { [pieceId]: before, ...others } = pieces;
    const next = change ? { ...others, [pieceId]: { ...before, ...change } } : others;
    return Object.keys(next).length > 0 ? { ...scene, pieces: next } : scene;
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
