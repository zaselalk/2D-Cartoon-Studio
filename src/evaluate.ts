/**
 * The cartoon as a pure function: same project and `t` in, same picture out.
 * Preview, scrubbing and export all go through evaluate(), which is what keeps
 * them identical. Never read clocks, true randomness or previous frames here.
 */
import { type Caption, captionAt } from './document/captions';
import { layoutProject, sceneAt, type PlacedClip, type PlacedScene } from './document/layout';
import type { ClipOf, Project, Scene, Shot } from './document/schema';
import { findElement, poseOf } from './elements';
import type { CharacterPose } from './elements/character';
import { piecePoses, placeOf } from './elements/place';
import type { ThingPose } from './elements/thing';
import type { Pose } from './elements/types';
import { type CameraPose, clamp, depthShift, depthSize, GROUND, lerp, PERSON, ramp, type Rect, WORLD_CENTER } from './elements/world';
import { formatOf, type Format } from './project';

/** Sync tests flash and beep together at every whole second. */
export const SYNC_LENGTH = 0.1;
export const syncTimes = (duration: number): number[] =>
  Array.from({ length: Math.max(0, Math.ceil(duration) - 1) }, (_, i) => i + 1);

export interface ScenePose {
  scene: Scene;
  camera: CameraPose;
  /** Everything in view, in the order it is drawn within its layer. */
  elements: Pose[];
  characters: CharacterPose[];
  /** The words being spoken, if the cartoon writes them. */
  caption: Caption | null;
  cloudShift: number;
  /** 0 = fully visible, 1 = black. */
  fade: number;
  flash: boolean;
}

// --- Camera ------------------------------------------------------------------

const ZOOM: Record<Format['shape'], Record<Shot, number>> = {
  vertical: { wide: 1.5, full: 2.26, medium: 1.95, close: 2.9 },
  widescreen: { wide: 1, full: 1.48, medium: 1.6, close: 2.5 },
  square: { wide: 1.2, full: 1.48, medium: 1.65, close: 2.6 },
};
/** Height of the middle of the face on a character of height 1. */
export const FACE_HEIGHT = 428;
/** How much of the frame a thing fills when the camera looks at it. */
const THING_FILLS = { full: 0.7, medium: 0.6, close: 0.85 };
/** How far down the frame the feet are in a full shot. In a tall frame that leaves room for captions below them. */
const FEET_AT: Record<Format['shape'], number> = { vertical: 0.75, widescreen: 0.86, square: 0.86 };
/** Room for a person's own width, when everyone has to fit in. */
const ELBOW_ROOM = 280;
/** How much of the world a wide shot shows from side to side. */
export const wideWidth = (shape: Format['shape']) => formatOf({ shape, resolution: 1080 }).viewWidth / ZOOM[shape].wide;
/** The narrowest painting is this much wider than a wide shot. */
const SPARE = 1.15;
/** How far a wide shot can move to the side whatever the background. */
export const wideReach = (shape: Format['shape']) => (wideWidth(shape) * (SPARE - 1)) / 2;
const WIDE_Y: Record<Format['shape'], number> = { vertical: 650, widescreen: 540, square: 650 };

/**
 * Where the background sits in the world. Pictures are sized so their ground line
 * meets the characters' feet and the widest shot never sees past their edges.
 */
export function backgroundRect(project: Project, scene: Scene): Rect {
  const background = placeOf(project, scene)?.base;
  if (background?.kind !== 'image') return { x: -600, y: -380, width: 3200, height: 1880 };
  const asset = project.assets.find((a) => a.id === background.assetId);
  const ratio = (asset?.width ?? 1) / (asset?.height ?? 1);
  const format = formatOf(project);
  const zoom = ZOOM[format.shape].wide;
  const viewW = format.viewWidth / zoom;
  const viewH = format.viewHeight / zoom;
  const top = WIDE_Y[format.shape] - viewH / 2;
  const height = Math.max(
    (GROUND - top) / background.ground,
    (top + viewH - GROUND) / (1 - background.ground),
    (viewW * SPARE) / ratio,
  );
  const width = height * ratio;
  return { x: WORLD_CENTER.x - width / 2, y: GROUND - background.ground * height, width, height };
}

/** Where someone is seen from side to side, by a camera at `x`. */
export const seenAt = (c: Pick<CharacterPose, 'x' | 'depth'>, x: number) => (c.depth ? c.x + depthShift(c.depth, { x, y: 0, zoom: 1 }) : c.x);
/** Where a camera has them in the middle. Whoever is far away shifts along with it, so it has to go further for them. */
function middleOf(people: CharacterPose[]): number {
  const middle = (xs: number[]) => (Math.min(...xs) + Math.max(...xs)) / 2;
  if (people.length === 1 && people[0].depth) return (people[0].x - WORLD_CENTER.x * people[0].depth) / (1 - people[0].depth);
  let x = middle(people.map((c) => c.x));
  if (people.some((c) => c.depth)) for (let i = 0; i < 24; i += 1) x = middle(people.map((c) => seenAt(c, x)));
  return x;
}
const footOf = (c: CharacterPose) => GROUND - (c.base ?? 0);
/** Space kept above the head of someone standing high up. */
const HEADROOM = 50;

function shotPose(
  clip: ClipOf<'camera'> | null, characters: CharacterPose[], things: ThingPose[], format: Format,
): CameraPose {
  const shot = clip?.shot ?? 'wide';
  const target = characters.find((c) => c.id === clip?.target);
  const zoom = ZOOM[format.shape][shot];
  const thing = clip?.target === undefined || target ? undefined : things.find((c) => c.id === clip.target);
  if (thing && shot !== 'wide') {
    const fits = THING_FILLS[shot] * Math.min(format.viewWidth / thing.width, format.viewHeight / thing.height);
    return { x: thing.x, y: thing.y - thing.height / 2, zoom: clamp(fits, ZOOM[format.shape].wide, ZOOM[format.shape].close * 1.3) };
  }
  let x = clip?.x ?? WORLD_CENTER.x;
  if (target) x = middleOf([target]);
  else if (thing) x = thing.x;
  else if (clip?.x === undefined && characters.length > 0 && (format.shape !== 'widescreen' || shot !== 'wide')) {
    // Narrow frames cannot hold the whole street, so centre on whoever is there.
    x = middleOf(characters);
  }
  if (shot === 'full') {
    // Whoever is looked at fills the same part of the frame, tall or small.
    const seen = target ? [target] : characters;
    const xs = seen.map((c) => seenAt(c, x));
    const across = target || xs.length === 0 ? 0 : Math.max(...xs) - Math.min(...xs) + ELBOW_ROOM;
    const near = clamp(zoom / Math.max(...seen.map((c) => c.scale), seen.length ? 0 : 1), ZOOM[format.shape].wide, across ? Math.max(ZOOM[format.shape].wide, format.viewWidth / across) : ZOOM[format.shape].close);
    if (!seen.some((c) => c.base)) return { x, y: GROUND - ((FEET_AT[format.shape] - 0.5) * format.viewHeight) / near, zoom: near };
    // Feet at different heights all have to be in it, and so do the heads above them.
    const feet = Math.max(...seen.map(footOf));
    const tall = feet - Math.min(...seen.map((c) => footOf(c) - PERSON * c.scale));
    const high = Math.max(ZOOM[format.shape].wide, Math.min(near, (format.viewHeight * (FEET_AT[format.shape] - 0.04)) / tall));
    return { x, y: feet - ((FEET_AT[format.shape] - 0.5) * format.viewHeight) / high, zoom: high };
  }
  if (shot === 'wide') {
    const usual = WIDE_Y[format.shape];
    const raised = characters.filter((c) => c.base);
    // Whoever stands high up should not lose their head.
    const top = Math.min(...raised.map((c) => footOf(c) - PERSON * c.scale)) - HEADROOM;
    return { x, y: raised.length ? Math.min(usual, top + format.viewHeight / zoom / 2) : usual, zoom };
  }
  const foot = target ? footOf(target) : GROUND;
  const height = target?.scale ?? 1;
  // From close by, someone far away is as large as anyone else.
  const near = target?.depth ? Math.max(ZOOM[format.shape].wide, zoom / depthSize(target.depth)) : zoom;
  return { x, y: foot - (shot === 'medium' ? 300 : FACE_HEIGHT - 45) * height, zoom: near };
}

/** Keeps the frame inside the background, zooming in if the background is too small. */
function keepInside({ x, y, zoom }: CameraPose, bounds: Rect, format: Format): CameraPose {
  const z = Math.max(zoom, format.viewWidth / bounds.width, format.viewHeight / bounds.height);
  const halfW = format.viewWidth / z / 2;
  const halfH = format.viewHeight / z / 2;
  return {
    x: clamp(x, bounds.x + halfW, bounds.x + bounds.width - halfW),
    y: clamp(y, bounds.y + halfH, bounds.y + bounds.height - halfH),
    zoom: z,
  };
}

function cameraPose(clips: PlacedClip[], elements: Pose[], bounds: Rect, format: Format, t: number): CameraPose {
  const characters = elements.filter((e) => e.kind === 'character');
  const things = elements.filter((e) => e.kind === 'thing');
  let pose = keepInside(shotPose(null, characters, things, format), bounds, format);
  for (const { clip, start } of clips) {
    if (clip.type !== 'camera' || t < start) continue;
    const next = keepInside(shotPose(clip, characters, things, format), bounds, format);
    const k = ramp(t, start, start + clip.ease);
    pose = { x: lerp(pose.x, next.x, k), y: lerp(pose.y, next.y, k), zoom: lerp(pose.zoom, next.zoom, k) };
  }
  return pose;
}

// --- Whole picture -----------------------------------------------------------

const FADE = 0.35;

function fadeAt(scenes: PlacedScene[], current: PlacedScene, local: number): number {
  const next = scenes[scenes.indexOf(current) + 1];
  // The opening scene follows nothing, and a cartoon should not start on a black picture.
  const fadeIn = current !== scenes[0] && current.scene.transition === 'fade' ? 1 - ramp(local, 0, FADE) : 0;
  const fadeOut = next?.scene.transition === 'fade' ? ramp(local, current.duration - FADE, current.duration) : 0;
  return Math.max(fadeIn, fadeOut);
}

export function evaluate(project: Project, t: number): ScenePose {
  const layout = layoutProject(project);
  const placed = sceneAt(layout, t);
  const { scene, clips } = placed;
  const local = Math.max(0, t - placed.start);
  const format = formatOf(project);
  const staged = scene.placed.flatMap((entry): Pose[] => {
    const element = findElement(project, entry.elementId);
    const pose = element && poseOf(element, {
      project, scene, placed: entry, t: local, duration: placed.duration, language: project.activeLanguage,
      clips: clips.filter(({ clip }) => 'elementId' in clip && clip.elementId === entry.elementId),
    });
    return pose ? [pose] : [];
  });
  const elements: Pose[] = [...piecePoses(project, scene, clips, local), ...staged];
  const depthOf = (e: Pose) => ('depth' in e && e.depth) || 0;
  return {
    scene,
    camera: cameraPose(clips, staged, backgroundRect(project, scene), format, local),
    // Whoever is nearer covers whoever and whatever is farther away.
    elements: staged.some((e) => e.kind === 'character' && e.depth) ? elements.toSorted((a, b) => depthOf(b) - depthOf(a)) : elements,
    characters: staged.filter((e) => e.kind === 'character'),
    caption: captionAt(project, clips, local),
    cloudShift: local * 9,
    fade: fadeAt(layout.scenes, placed, local),
    flash: !!project.syncTest
      && syncTimes(layout.duration).some((s) => t >= s - 1e-6 && t < s + SYNC_LENGTH - 1e-6),
  };
}
