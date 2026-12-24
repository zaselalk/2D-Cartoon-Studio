/**
 * Every change the editor can make, as functions from one project to the next.
 * A project is never modified in place: undo, caching and rendering rely on it.
 */
import type { Drawing } from './drawing';
import { type Part, type PartSlot, withPart } from './parts';
import { layoutScene, lineVersion, type PlacedClip } from './layout';
import { elementsOf, findElement, isSpeaker, isStaged, KINDS } from '../elements';
import { MOST_EARLIER } from './schema';
import type {
  AiChoice, Asset, Character, Clip, ClipOf, Element, ElementKind, ElementOf, Facing, Piece, Placed, Project, Scene, Sounds,
} from './schema';
import { shapeOf } from '../elements/thing';
import { PEOPLE_DEPTH, PERSON } from '../elements/world';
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
export function freeTime(p: Project, sceneId: string, like: Pick<Clip, 'type'> & { elementId?: string; pieceId?: string }, at: number): number {
  const scene = findScene(p, sceneId);
  if (!scene || like.type === 'sound') return at;
  const track = placedIn(p, scene).filter(({ clip }) =>
    clip.type === like.type && ('elementId' in clip ? clip.elementId : undefined) === like.elementId && (clip.type === 'move' ? clip.pieceId : undefined) === like.pieceId);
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

/** From now on it stays for its own length, instead of until a line or the end of the scene. */
const withoutUntil = ({ until: _, ...clip }: ClipOf<'show'>): ClipOf<'show'> => clip;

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
    if (clip.type === 'show' && edge === 'end') return { ...withoutUntil(clip), duration };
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
    clips: scene.clips.filter((c) => !removed.has(c.id)).map((c) => {
      const clip = c.type === 'show' && c.until?.line !== undefined && removed.has(c.until.line)
        ? { ...withoutUntil(c), duration: round(placed.find((x) => x.clip.id === c.id)!.duration) } : c;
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
  const copy = original.clip.type === 'show' ? { ...withoutUntil(original.clip), duration: round(Math.min(3, original.duration)) } : original.clip;
  return moveClip(addClip(p, sceneId, { ...copy, id }), sceneId, id, original.end);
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

/** Half the width of something standing in a scene. */
const halfWidth = (p: Project, element: Element | undefined, scale = 1): number =>
  element?.kind === 'thing' ? (element.height * PERSON * scale * shapeOf(p, element)) / 2 : element?.kind === 'character' ? 75 * element.look.height : 0;

/** The spot nearest the middle where a thing covers nobody and nothing, or else the one where it covers least. */
function clearSpot(p: Project, scene: Scene, thing: ElementOf<'thing'>): number {
  const [min, max] = STAGE_RANGE[p.shape];
  const middle = (min + max) / 2;
  const taken = scene.placed.flatMap((c) => {
    const half = halfWidth(p, findElement(p, c.elementId), c.scale);
    return half > 0 ? [{ x: c.x, half }] : [];
  });
  const gap = (x: number) => Math.min(0, ...taken.map((c) => Math.abs(c.x - x) - c.half - halfWidth(p, thing)));
  const spots = [0, 1, -1, 2, -2, 3, -3, 4, -4].map((step) => middle + (step * (max - min)) / 8);
  return spots.reduce((best, x) => (gap(x) > gap(best) + 1e-6 ? x : best));
}

/** Brings an element into a scene. Those that are only heard, or are a background, are never placed. */
export function addToScene(p: Project, sceneId: string, elementId: string): Project {
  const element = findElement(p, elementId);
  if (!element || !isStaged(element)) return p;
  return updateScene(p, sceneId, (scene) => {
    if (scene.placed.some((c) => c.elementId === elementId)) return scene;
    const [min, max] = STAGE_RANGE[p.shape];
    const middle = (min + max) / 2;
    if (element.kind !== 'character') return { ...scene, placed: [...scene.placed, { elementId, x: element.kind === 'thing' ? clearSpot(p, scene, element) : middle, facing: 'right' }] };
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
    story: { ...p.story!, script: { ...script, characters: script.characters.map((c) => (c.id === id ? { ...c, name: after.name, look: after.look, wears: after.wears } : c)) } },
  };
}

/** What every kind has, so that it can be changed without knowing which it is. */
export const describeElement = (p: Project, id: string, change: { name?: string; about?: string }): Project => {
  const element = findElement(p, id);
  if (!element) return p;
  const changed = updateElement(p, id, element.kind, (e) => ({ ...e, ...change }));
  // In the library, an item is called what its element is called.
  const next = p.item?.elementId === id && change.name?.trim() ? { ...changed, name: change.name.trim() } : changed;
  const script = next.story?.script;
  // Characters are kept in step by updateElement. The words of a text are its versions, not its name.
  if (!script || element.kind === 'character' || element.kind === 'text') return next;
  const reworded = <T extends { id: string; name: string; about: string }>(x: T): T => (x.id === id ? { ...x, ...change } : x);
  const place = script.places?.some((x) => x.id === id);
  return {
    ...next,
    story: {
      ...next.story!,
      script: {
        ...script,
        ...(script.items ? { items: script.items.map(reworded) } : {}),
        ...(script.places ? { places: script.places.map((x) => reworded({ ...x, pieces: x.pieces.map(reworded) })) } : {}),
        ...(place && change.about !== undefined ? { scenes: script.scenes.map((s) => (s.placeId === id ? { ...s, place: change.about! } : s)) } : {}),
      },
    },
  };
};

type Remade = ElementOf<'thing' | 'picture' | 'place'>;
export type Version = NonNullable<Remade['earlier']>[number];
/** What an element looks like now, if it has been made. */
export function versionOf(e: Remade): Version | null {
  if (e.kind === 'place') return e.base.kind === 'image' ? { assetId: e.base.assetId } : null;
  if (e.assetId) return { assetId: e.assetId, ...(e.kind === 'thing' ? { height: e.height } : {}) };
  return e.kind === 'thing' && e.drawing ? { drawing: e.drawing, height: e.height } : null;
}
const sameVersion = (a: Version, b: Version) => a.assetId === b.assetId && JSON.stringify(a.drawing) === JSON.stringify(b.drawing);
/** Keeps what an element looks like now, before that changes. The oldest is forgotten when there are too many. */
export function remembered<E extends Remade>(e: E): E {
  const now = versionOf(e);
  return now ? { ...e, earlier: [now, ...(e.earlier ?? []).filter((x) => !sameVersion(x, now))].slice(0, MOST_EARLIER) } : e;
}

/** The earlier versions of something that takes the place of what was there, which becomes one of them unless it looks the same. */
export const earlierThan = (next: Remade, before: Remade): Version[] => { const now = versionOf(next); return (remembered(before).earlier ?? []).filter((x) => !now || !sameVersion(x, now)); };

/** Goes back to an earlier version. The one it had is kept in its place. */
export function goBackTo(p: Project, id: string, version: Version): Project {
  const element = findElement(p, id);
  if (element?.kind !== 'thing' && element?.kind !== 'picture' && element?.kind !== 'place') return p;
  return updateElement(p, id, element.kind, (now) => {
    const { rough: _, ...e } = remembered(now) as Remade & { rough?: string };
    const earlier = e.earlier?.filter((x) => !sameVersion(x, version));
    const { assetId, drawing, height } = version;
    if (e.kind === 'place') return assetId ? { ...e, earlier, base: { kind: 'image' as const, assetId, ground: e.base.kind === 'image' ? e.base.ground : 0.75 } } : now;
    if (e.kind === 'picture') return assetId ? { ...e, earlier, assetId } : now;
    const { assetId: __, ...thing } = e;
    return { ...thing, earlier, ...(assetId ? { assetId } : {}), ...(drawing ? { drawing } : {}), ...(height ? { height } : {}) };
  });
}

/**
 * Shows a drawing in place of whatever the thing had. A changed drawing keeps its
 * scale, so a car that gets a roof rack grows taller instead of shrinking to fit.
 */
export const keepDrawing = (p: Project, id: string, drawing: Drawing, changed: boolean): Project =>
  updateElement(p, id, 'thing', (now) => {
    const { assetId: _, rough: __, change: ___, ...e } = remembered(now);
    const grow = changed && e.drawing ? drawing.view.height / e.drawing.view.height : 1;
    return { ...e, drawing, height: +Math.min(20, Math.max(0.02, e.height * grow)).toFixed(4) };
  });

/** Puts a drawn part on a character, or takes it off. */
export const setPart = (p: Project, id: string, slot: PartSlot, part: Part | null): Project =>
  updateElement(p, id, 'character', ({ parts, ...e }) => {
    const next = withPart(parts, slot, part);
    // Taken off means that it is not wanted, so it is not missing either.
    const { [slot as 'hat']: _, ...wears } = e.wears ?? {};
    return { ...e, ...(next ? { parts: next } : {}), ...(part || !e.wears ? {} : { wears: Object.keys(wears).length ? wears : undefined }) };
  });

/** Says what a character should wear, for AI to draw. Without words, nothing special. */
export const setWears = (p: Project, id: string, slot: 'hat' | 'top', words: string): Project =>
  updateElement(p, id, 'character', (e) => ({ ...e, wears: { ...e.wears, [slot]: words.slice(0, 300) } }));

/** Changes the words of a text in one language. */
export const setWords = (p: Project, id: string, language: string, words: string): Project =>
  updateElement(p, id, 'text', (e) => ({ ...e, versions: { ...e.versions, [language]: { ...e.versions[language], text: words } } }));

/** Says how someone should sound, in the script too, so that it stays when the storyboard is made again. */
export function setSounds(p: Project, id: string, sounds: Sounds): Project {
  const element = findElement(p, id);
  if (!element || !isSpeaker(element)) return p;
  const said: Sounds = { ...(sounds.gender ? { gender: sounds.gender } : {}), ...(sounds.tone?.trim() ? { tone: sounds.tone.slice(0, 80) } : {}) };
  const change = <T extends { id: string }>(x: T): T => (x.id === id ? { ...x, sounds: Object.keys(said).length ? said : undefined } : x);
  const script = p.story?.script;
  const next = { ...p, elements: p.elements.map(change) };
  return script ? { ...next, story: { ...p.story!, script: { ...script, characters: script.characters.map(change), ...(script.narrator ? { narrator: change(script.narrator) } : {}) } } } : next;
}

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

/** Whether an element is seen or heard in a scene, as its background or as part of it too. */
const isIn = (p: Project, s: Scene, id: string): boolean => s.placeId === id || s.placed.some((c) => c.elementId === id)
  || s.clips.some((c) => 'elementId' in c && c.elementId === id)
  || elementsOf(p, 'place').some((e) => e.id === s.placeId && e.pieces.some((x) => x.elementId === id));

/**
 * Makes a second thing just like one in a scene and puts it beside where that one is
 * at a moment. It comes and goes with the original, but it stays where it is put.
 */
export function duplicateThing(p: Project, sceneId: string, elementId: string, time: number, id = newId()): Project {
  const scene = findScene(p, sceneId);
  const thing = findElement(p, elementId);
  const entry = scene?.placed.find((c) => c.elementId === elementId);
  const from = positionAt(p, sceneId, elementId, time);
  if (!scene || thing?.kind !== 'thing' || !entry || !from) return p;
  const scale = scaleAt(p, sceneId, elementId, time);
  const [min, max] = STAGE_RANGE[p.shape];
  const step = Math.min(halfWidth(p, thing, scale) * 2.1, (max - min) / 2) * (from.x > (min + max) / 2 ? -1 : 1);
  const at = p.elements.indexOf(thing) + 1;
  const copy: Element = { ...thing, id, name: `${thing.name} copy`.trim().slice(0, 80) };
  return updateScene({ ...p, elements: p.elements.toSpliced(at, 0, copy) }, sceneId, (s) => ({
    ...s,
    placed: [...s.placed, { ...entry, elementId: id, x: within(from.x + step, WORLD.x), y: from.y, scale }],
    clips: [...s.clips, ...s.clips.flatMap((c): Clip[] => (c.type === 'show' && c.elementId === elementId ? [{ ...c, id: newId(), elementId: id }] : []))],
  }));
}

/** Scenes an element is seen or heard in, or is the background of. */
export const scenesWith = (p: Project, id: string): Scene[] => p.scenes.filter((s) => isIn(p, s, id));

/** Deletes an element everywhere. A place that is still some scene's background stays, since every scene needs one. */
export function removeElement(p: Project, id: string): Project {
  if (p.scenes.some((s) => s.placeId === id)) return p;
  const pieces = new Set(elementsOf(p, 'place').flatMap((e) => e.pieces.filter((x) => x.elementId === id).map((x) => x.id)));
  return {
    ...p,
    elements: p.elements.filter((e) => e.id !== id).map((e) => (
      e.kind === 'place' && e.pieces.some((x) => x.elementId === id) ? { ...e, pieces: e.pieces.filter((x) => x.elementId !== id) } : e)),
    scenes: p.scenes.map((scene) => removeClipsWhere(p, withoutElement(p, scene, id), (c) => c.type === 'move' && c.pieceId !== undefined && pieces.has(c.pieceId))),
  };
}

// --- Where things are --------------------------------------------------------

export interface Position { x: number; /** Height above the ground. */ y: number; /** People only: how far away, unless it is as usual. */ depth?: number }

const DESTINATION = { x: 'toX', y: 'toY', depth: 'toDepth', scale: 'toScale' } as const;
type Going = Partial<Record<(typeof DESTINATION)[keyof typeof DESTINATION], number>>;

/** The clip that has brought an element to where it is along one direction, or to its size, if any. */
const latestMove = (p: Project, scene: Scene, elementId: string, time: number, what: keyof typeof DESTINATION, pieceId?: string) =>
  placedIn(p, scene).findLast(({ clip, start }) => {
    // At the very start of a move nothing has moved yet.
    if (start > time - 1e-6 || !('elementId' in clip) || clip.elementId !== elementId) return false;
    if (clip.type === 'move') return clip.pieceId === pieceId && (clip as Going)[DESTINATION[what]] !== undefined;
    return clip.type === 'action' && clip.action === 'walkTo' && (clip as Going)[DESTINATION[what]] !== undefined;
  })?.clip;
const goesTo = (clip: Clip | undefined, what: keyof typeof DESTINATION) => (clip as Going | undefined)?.[DESTINATION[what]];

/** Where an element is, or is on its way to, at a moment in the scene. */
export function positionAt(p: Project, sceneId: string, elementId: string, time: number): Position | undefined {
  const scene = findScene(p, sceneId);
  const entry = scene?.placed.find((c) => c.elementId === elementId);
  if (!scene || !entry) return undefined;
  const to = (what: 'x' | 'y' | 'depth') => goesTo(latestMove(p, scene, elementId, time, what), what);
  const depth = to('depth') ?? entry.depth ?? 0;
  return { x: to('x') ?? entry.x, y: to('y') ?? entry.y ?? 0, ...(depth ? { depth } : {}) };
}

const WORLD = { x: [-600, 2600], y: [-600, 1500] } as const;
const within = (v: number, [min, max]: readonly [number, number]) => Math.round(Math.min(max, Math.max(min, v)));
export const clampDepth = (depth: number) => +Math.min(PEOPLE_DEPTH[1], Math.max(PEOPLE_DEPTH[0], depth)).toFixed(2);

/** Changes the position `positionAt` reports: where a clip ends up, or the starting spot before any. */
export function setPosition(p: Project, sceneId: string, elementId: string, time: number, to: Partial<Position>): Project {
  const isPerson = findElement(p, elementId)?.kind === 'character';
  return updateScene(p, sceneId, (scene) => (['x', 'y', 'depth'] as const).reduce((next, axis) => {
    if (to[axis] === undefined) return next;
    const value = axis === 'depth' ? clampDepth(to[axis]) : within(to[axis], WORLD[axis]);
    // Someone who has set off goes there, rather than having started there.
    const by = latestMove(p, scene, elementId, time, axis) ?? (isPerson ? latestMove(p, scene, elementId, time, 'x') : undefined);
    if (by) return updateClipIn(next, by.id, (clip) => ({ ...clip, [DESTINATION[axis]]: value }) as Clip);
    return { ...next, placed: next.placed.map((c) => (c.elementId === elementId ? { ...c, [axis]: value } : c)) };
  }, scene));
}

/** How large an element is compared with its own size, or is on its way to being. */
export function scaleAt(p: Project, sceneId: string, elementId: string, time: number): number {
  const scene = findScene(p, sceneId);
  return (scene && goesTo(latestMove(p, scene, elementId, time, 'scale'), 'scale')) ?? scene?.placed.find((c) => c.elementId === elementId)?.scale ?? 1;
}

export const clampScale = (scale: number) => +Math.min(20, Math.max(0.05, scale)).toFixed(3);

/** Changes the size `scaleAt` reports, the way `setPosition` does with places. */
export function setScale(p: Project, sceneId: string, elementId: string, time: number, scale: number): Project {
  const scene = findScene(p, sceneId);
  const by = scene && latestMove(p, scene, elementId, time, 'scale');
  return by ? patchClip(p, sceneId, by.id, 'move', { toScale: clampScale(scale) }) : updatePlaced(p, sceneId, elementId, { scale: clampScale(scale) });
}

/** Turns someone at a moment: from the start of the scene, or with a turn of their own once they have walked or turned. */
export function turnTo(p: Project, sceneId: string, elementId: string, time: number, facing: Facing, id = newId()): Project {
  const scene = findScene(p, sceneId);
  if (!scene) return p;
  const last = placedIn(p, scene).findLast(({ clip, start }) =>
    start <= time && clip.type === 'action' && clip.elementId === elementId && (clip.action === 'walkTo' || clip.action === 'turn'));
  if (last?.clip.type !== 'action') return updatePlaced(p, sceneId, elementId, { facing });
  if (last.clip.action === 'turn') return patchClip(p, sceneId, last.clip.id, 'action', { facing });
  // Turning halfway would end the walk there, so it waits.
  return addClip(p, sceneId, { id, type: 'action', elementId, action: 'turn', facing, start: { at: round(Math.max(time, last.end)) }, duration: 0.5 });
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

/** Another of the same thing in the same place, beside where the first is in a scene. */
export function copyPiece(p: Project, placeId: string, pieceId: string, id = newId(), scene?: Scene): Project {
  return updateElement(p, placeId, 'place', (e) => {
    const original = e.pieces.find((x) => x.id === pieceId);
    if (!original) return e;
    const { locked: _, ...rest } = original;
    const { own: __, ...spot } = scene?.placeId === placeId ? pieceIn(scene, original) : { ...original, own: false };
    const piece = { ...rest, x: spot.x, y: spot.y, scale: spot.scale };
    const [min, max] = STAGE_RANGE[p.shape];
    const step = Math.max(60, Math.min(halfWidth(p, findElement(p, piece.elementId), piece.scale) * 2.1, (max - min) / 2)) * (piece.x > (min + max) / 2 ? -1 : 1);
    return { ...e, pieces: e.pieces.toSpliced(e.pieces.findIndex((x) => x.id === pieceId) + 1, 0, { ...piece, id, x: within(piece.x + step, WORLD.x) }) };
  });
}

export function removePiece(p: Project, placeId: string, pieceId: string): Project {
  const next = updateElement(p, placeId, 'place', (e) => ({ ...e, pieces: e.pieces.filter((x) => x.id !== pieceId) }));
  const back = next.scenes.filter((s) => s.pieces?.[pieceId]).reduce((x, s) => changePieceHere(x, s.id, pieceId, null), next);
  return back.scenes.reduce((x, s) => updateScene(x, s.id, (scene) => removeClipsWhere(x, scene, (c) => c.type === 'move' && c.pieceId === pieceId)), back);
}

/** Where a piece is and how large, in one scene, and whether that scene has it that way for itself. */
export function pieceIn(scene: Scene, piece: Piece): Position & { scale: number; own: boolean } {
  const here = scene.pieces?.[piece.id];
  return { x: here?.x ?? piece.x, y: here?.y ?? piece.y, scale: here?.scale ?? piece.scale, own: here?.x !== undefined || here?.y !== undefined || here?.scale !== undefined };
}

/** Where a piece is, or is on its way to, at a moment in a scene. */
export function pieceAt(p: Project, scene: Scene, piece: Piece, time: number): Position & { scale: number } {
  const { x, y, scale } = pieceIn(scene, piece);
  const to = (what: 'x' | 'y' | 'scale') => goesTo(latestMove(p, scene, scene.placeId, time, what, piece.id), what);
  return { x: to('x') ?? x, y: to('y') ?? y, scale: to('scale') ?? scale };
}

/** Changes what `pieceAt` reports: where a clip of this scene takes the piece, or else where it stands. */
export function setPieceAt(p: Project, sceneId: string, pieceId: string, time: number, to: Partial<Position & { scale: number }>): Project {
  const scene = findScene(p, sceneId);
  if (!scene) return p;
  return (['x', 'y', 'scale'] as const).reduce((next, what) => {
    const value = to[what];
    if (value === undefined) return next;
    const by = latestMove(p, scene, scene.placeId, time, what, pieceId);
    if (!by) return arrangePiece(next, scene.placeId, sceneId, pieceId, { [what]: value });
    return patchClip(next, sceneId, by.id, 'move', { [DESTINATION[what]]: what === 'scale' ? clampScale(value) : within(value, WORLD[what]) });
  }, p);
}

/** Moves or resizes a piece: in every scene set in the place, or only in this one if it already goes its own way here. */
export function arrangePiece(p: Project, placeId: string, sceneId: string, pieceId: string, to: Partial<Position & { scale: number }>): Project {
  const scene = findScene(p, sceneId);
  const place = findElement(p, placeId);
  const piece = place?.kind === 'place' ? place.pieces.find((x) => x.id === pieceId) : undefined;
  if (!piece) return p;
  const change = {
    ...(to.x === undefined ? {} : { x: within(to.x, WORLD.x) }), ...(to.y === undefined ? {} : { y: within(to.y, WORLD.y) }), ...(to.scale === undefined ? {} : { scale: clampScale(to.scale) }),
  };
  return scene?.placeId === placeId && pieceIn(scene, piece).own ? changePieceHere(p, sceneId, pieceId, change) : updatePiece(p, placeId, pieceId, change);
}

/** Lets a piece go its own way in one scene from where it is now, or puts it back as it is in the others. */
export function setPieceOwn(p: Project, scene: Scene, piece: Piece, own: boolean): Project {
  const { own: before, ...now } = pieceIn(scene, piece);
  if (before === own) return p;
  if (own) return changePieceHere(p, scene.id, piece.id, now);
  const back = changePieceHere(p, scene.id, piece.id, null);
  return scene.pieces?.[piece.id]?.hidden ? changePieceHere(back, scene.id, piece.id, { hidden: true }) : back;
}

/** Makes how a piece is in one scene count for every scene set in the place. */
export function sharePiece(p: Project, scene: Scene, piece: Piece): Project {
  const { x, y, scale } = pieceIn(scene, piece);
  return setPieceOwn(updatePiece(p, scene.placeId, piece.id, { x, y, scale }), scene, piece, false);
}

/** Gives a scene another background. What it changed about the old one's pieces no longer means anything. */
export const setPlace = (p: Project, sceneId: string, placeId: string): Project =>
  updateScene(p, sceneId, (before) => {
    const { pieces: _, ...scene } = removeClipsWhere(p, before, (c) => before.placeId !== placeId && c.type === 'move' && c.pieceId !== undefined);
    return { ...scene, placeId };
  });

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

export const addAsset = (p: Project, asset: Asset): Project => ({ ...p, assets: [...p.assets, asset] });
