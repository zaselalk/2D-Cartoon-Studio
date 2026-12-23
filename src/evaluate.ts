/**
 * The cartoon as a pure function: same project and `t` in, same picture out.
 * Preview, scrubbing and export all go through evaluate(), which is what keeps
 * them identical. Never read clocks, true randomness or previous frames here.
 */
import { layoutProject, lineVersion, sceneAt, type PlacedClip, type PlacedScene } from './document/layout';
import type { Character, ClipOf, Expression, MouthShape, Project, Scene, Shot } from './document/schema';
import { formatOf, type Format } from './project';

/** Middle of the painted world; distant layers shift relative to this point. */
export const WORLD_CENTER = { x: 960, y: 540 };
/** Height of the characters' feet. */
export const GROUND = 890;

/** Sync tests flash and beep together at every whole second. */
export const SYNC_LENGTH = 0.1;
export const syncTimes = (duration: number): number[] =>
  Array.from({ length: Math.max(0, Math.ceil(duration) - 1) }, (_, i) => i + 1);

export const THIGH = 95;
export const SHIN = 95;
export const HIP_HEIGHT = 180;
export const HIP_SPREAD = 14;
const ANKLE_HEIGHT = 14;
/** Height of the middle of the face on a character of height 1. */
const FACE_HEIGHT = 428;

export interface LegPose { thigh: number; shin: number; foot: number }
export interface ArmPose { upper: number; fore: number }

export interface FacePose {
  /** 1 = open, near 0 = shut, above 1 = wide. */
  eyeOpen: number;
  /** Up is positive. */
  browLift: number;
  /** Positive slants the brows into a frown, negative into worry. */
  browTilt: number;
  /** 1 = smile, -1 = frown. Used while the mouth is at rest. */
  smile: number;
  mouth: MouthShape;
}

export interface CharacterPose {
  id: string;
  x: number;
  /** Height above the ground, for jumps. */
  air: number;
  facing: 1 | -1;
  scale: number;
  bob: number;
  lean: number;
  head: number;
  face: FacePose;
  nearLeg: LegPose;
  farLeg: LegPose;
  nearArm: ArmPose;
  farArm: ArmPose;
}

export interface CameraPose { x: number; y: number; zoom: number }
export interface Rect { x: number; y: number; width: number; height: number }

export interface ScenePose {
  scene: Scene;
  camera: CameraPose;
  characters: CharacterPose[];
  cloudShift: number;
  /** 0 = fully visible, 1 = black. */
  fade: number;
  flash: boolean;
}

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Smooth 0 to 1 ramp between two times. */
const ramp = (t: number, from: number, to: number) => {
  if (to <= from) return t >= from ? 1 : 0;
  const k = clamp((t - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
};
/** Repeatable stand-in for randomness, 0 to 1. */
const noise = (seed: number, n: number) => {
  const v = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
const seedOf = (text: string) => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);

// --- Walking -----------------------------------------------------------------

const STRIDE = 260;
const STANCE = 0.6;

/** Share of the distance covered: constant speed with a short speed-up and slow-down. */
function walkProgress(elapsed: number, total: number): number {
  if (elapsed >= total) return 1;
  const ease = Math.min(0.6, total / 3);
  const u = Math.max(0, elapsed);
  const speed = 1 / (total - ease);
  if (u < ease) return (speed * u * u) / (2 * ease);
  if (u > total - ease) return 1 - (speed * (total - u) ** 2) / (2 * ease);
  return speed * (u - ease / 2);
}

/** Two-bone IK: joint angles that put the ankle at (dx, dy) from the hip, knee forward. */
function solveLeg(dx: number, dy: number, footPitch: number): LegPose {
  const d = Math.min(Math.hypot(dx, dy), THIGH + SHIN - 0.5);
  const toTarget = Math.atan2(-dx, dy);
  const hipBend = Math.acos((THIGH ** 2 + d ** 2 - SHIN ** 2) / (2 * THIGH * d));
  const knee = Math.PI - Math.acos((THIGH ** 2 + SHIN ** 2 - d ** 2) / (2 * THIGH * SHIN));
  const thigh = toTarget - hipBend;
  return { thigh, shin: knee, foot: footPitch - thigh - knee };
}

/**
 * Foot placement follows distance travelled, not time, so planted feet stay
 * still on the ground whatever the walking speed.
 */
function legPose(travelled: number, near: boolean, bob: number, settle: number): LegPose {
  const phase = (travelled / STRIDE + (near ? 0 : 0.5)) % 1;
  const reach = (STRIDE * STANCE) / 2;
  let footX: number;
  let lift = 0;
  let pitch = 0;
  if (phase < STANCE) {
    footX = lerp(reach, -reach, phase / STANCE);
  } else {
    const swing = (phase - STANCE) / (1 - STANCE);
    footX = lerp(-reach, reach, swing * swing * (3 - 2 * swing));
    lift = Math.sin(swing * Math.PI) * 38;
    pitch = Math.sin(swing * Math.PI * 2) * 0.45;
  }
  const x = lerp(footX, near ? 18 : -18, settle);
  const up = lerp(lift, 0, settle) + Math.sin(settle * Math.PI) * (near ? 10 : 4);
  return solveLeg(x, HIP_HEIGHT - bob - ANKLE_HEIGHT - up, pitch * (1 - settle));
}

interface Travel {
  x: number;
  facing: 1 | -1;
  /** Ground covered by the current or latest walk, in the character's own units. */
  travelled: number;
  /** 1 while striding, 0 while standing. */
  walking: number;
}

function travel(start: Scene['cast'][number], scale: number, clips: PlacedClip<ClipOf<'action'>>[], t: number): Travel {
  const moves = clips.filter(({ clip }) => clip.action === 'walkTo' || clip.action === 'turn');
  const state: Travel = { x: start.x, facing: start.facing === 'right' ? 1 : -1, travelled: 0, walking: 0 };
  moves.forEach(({ clip, start: from, duration, end }, i) => {
    if (t < from) return;
    if (clip.action === 'turn') {
      if (clip.facing) state.facing = clip.facing === 'right' ? 1 : -1;
      return;
    }
    const distance = (clip.toX ?? state.x) - state.x;
    if (Math.abs(distance) < 1) return;
    // A new move interrupts one that is still going.
    const until = Math.min(end, moves[i + 1]?.start ?? Infinity);
    const done = walkProgress(Math.min(t, until) - from, Math.max(duration, 0.1));
    state.facing = distance > 0 ? 1 : -1;
    state.x += distance * done;
    state.travelled = Math.abs(distance * done) / scale;
    state.walking = ramp(t, from, from + 0.3) * (1 - ramp(t, until - 0.3, until + 0.25));
  });
  return state;
}

// --- Face --------------------------------------------------------------------

const FACES: Record<Expression, Pick<FacePose, 'eyeOpen' | 'browLift' | 'browTilt' | 'smile'>> = {
  neutral: { eyeOpen: 1, browLift: 0, browTilt: 0, smile: 0.35 },
  happy: { eyeOpen: 1, browLift: 5, browTilt: -0.05, smile: 1 },
  sad: { eyeOpen: 0.75, browLift: 1, browTilt: -0.4, smile: -0.8 },
  angry: { eyeOpen: 0.8, browLift: -7, browTilt: 0.45, smile: -0.6 },
  surprised: { eyeOpen: 1.3, browLift: 14, browTilt: 0, smile: 0 },
  worried: { eyeOpen: 1.05, browLift: 6, browTilt: -0.32, smile: -0.35 },
};

const BLINK_EVERY = 3.1;
const BLINK_LENGTH = 0.2;

function blink(t: number, seed: number): number {
  const n = Math.floor(t / BLINK_EVERY);
  const since = t - n * BLINK_EVERY - 0.8 - noise(seed, n) * 1.8;
  return since > 0 && since < BLINK_LENGTH ? 1 - 0.93 * Math.sin((since / BLINK_LENGTH) * Math.PI) : 1;
}

/** Rough mouth movement for lines that have no voice, or a voice without lip-sync. */
function guessMouth(local: number, duration: number, seed: number): MouthShape {
  if (local > duration - 0.12) return 'X';
  const shapes: MouthShape[] = ['B', 'C', 'D', 'C', 'E', 'F', 'A', 'B'];
  return shapes[Math.floor(noise(seed, Math.floor(local / 0.11)) * shapes.length)];
}

function facePose(clips: PlacedClip[], t: number, seed: number, language: string): FacePose {
  const face = { ...FACES.neutral };
  let resting: MouthShape = 'X';
  let mouth: MouthShape = 'X';
  for (const { clip, start, duration, end } of clips) {
    if (clip.type === 'expression') {
      const k = ramp(t, start, start + 0.15) * (1 - ramp(t, end - 0.15, end));
      const to = FACES[clip.expression];
      for (const key of ['eyeOpen', 'browLift', 'browTilt', 'smile'] as const) face[key] = lerp(face[key], to[key], k);
      if (clip.expression === 'surprised' && k > 0.5) resting = 'F';
    } else if (clip.type === 'dialogue' && t >= start && t < end) {
      const cues = lineVersion(clip, language).take?.mouth;
      mouth = cues?.length
        ? (cues.findLast((cue) => cue.t <= t - start)?.shape ?? 'X')
        : guessMouth(t - start, duration, seed + seedOf(clip.id));
    }
  }
  return { ...face, eyeOpen: face.eyeOpen * blink(t, seed), mouth: mouth === 'X' ? resting : mouth };
}

// --- Character ---------------------------------------------------------------

/** Rises at the start of a gesture and falls at its end. */
const envelope = (t: number, { start, end, duration }: PlacedClip) => {
  const edge = Math.min(0.4, duration / 3);
  return ramp(t, start, start + edge) * (1 - ramp(t, end - edge, end));
};

function characterPose(
  character: Character, start: Scene['cast'][number], sceneClips: PlacedClip[], t: number, language: string,
): CharacterPose {
  const mine = sceneClips.filter(({ clip }) => 'characterId' in clip && clip.characterId === character.id);
  const actions = mine.filter((c): c is PlacedClip<ClipOf<'action'>> => c.clip.type === 'action');
  const seed = seedOf(character.id);
  const scale = character.look.height;
  const { x, facing, travelled, walking } = travel(start, scale, actions, t);

  const phase = travelled / STRIDE;
  const breath = Math.sin(t * 2.4 + seed) * 1.5;
  // Walking keeps the hips low so the legs can reach; standing straightens the knees.
  let bob = lerp(breath - 21, Math.cos(phase * Math.PI * 4) * -5, walking);
  let lean = 0.05 * walking;
  let head = 0.03 * Math.sin(phase * Math.PI * 4) * walking;
  let air = 0;
  const swing = Math.cos(phase * Math.PI * 2) * 0.55 * walking;
  const nearArm: ArmPose = { upper: swing + 0.06, fore: -0.25 - Math.abs(swing) * 0.4 };
  const farArm: ArmPose = { upper: -swing - 0.06, fore: -0.25 - Math.abs(swing) * 0.4 };
  const moveArm = (arm: ArmPose, upper: number, fore: number, k: number) => {
    arm.upper = lerp(arm.upper, upper, k);
    arm.fore = lerp(arm.fore, fore, k);
  };

  // People move a little while they talk.
  for (const { clip, start: from, end } of mine) {
    if (clip.type !== 'dialogue') continue;
    const k = ramp(t, from, from + 0.25) * (1 - ramp(t, end - 0.25, end));
    const u = t - from;
    head += Math.sin(u * 5.3 + seed) * 0.035 * k;
    moveArm(farArm, -0.3 + Math.sin(u * 2.3 + seed) * 0.15, -0.95 + Math.sin(u * 4.1 + seed) * 0.5, k * (1 - walking));
  }

  for (const placed of actions) {
    const { clip, start: from, duration } = placed;
    const k = envelope(t, placed);
    if (k === 0 && clip.action !== 'jump') continue;
    const u = t - from;
    switch (clip.action) {
      case 'wave': {
        // The far arm waves: it reaches out in front, clear of the face.
        const waving = Math.sin(u * Math.PI * 4) * 0.4;
        moveArm(farArm, -1.75, -0.85 + waving, k);
        head += (-0.09 + waving * 0.08) * k;
        break;
      }
      case 'point':
        moveArm(farArm, -1.5, -0.05, k);
        lean += 0.04 * k;
        break;
      case 'nod':
        head += (0.06 + Math.sin(u * Math.PI * 4) * 0.1) * k;
        break;
      case 'shakeHead':
        head += Math.sin(u * Math.PI * 5) * 0.11 * k;
        break;
      case 'cheer': {
        const pump = Math.sin(u * Math.PI * 5) * 0.18;
        moveArm(farArm, -2.35 + pump, -0.3, k);
        moveArm(nearArm, 2.35 - pump, 0.3, k);
        bob += Math.abs(Math.sin(u * Math.PI * 2.5)) * 10 * k;
        break;
      }
      case 'think':
        moveArm(nearArm, -1.1, -1.95, k);
        head += -0.08 * k;
        break;
      case 'jump': {
        if (u < 0 || u > duration) break;
        // Crouch, fly, land.
        const crouch = duration * 0.22;
        const flight = clamp((u - crouch) / (duration - 2 * crouch), 0, 1);
        air = 130 * scale * 4 * flight * (1 - flight);
        const bend = u < crouch ? Math.sin((u / crouch) * Math.PI)
          : u > duration - crouch ? Math.sin(((duration - u) / crouch) * Math.PI) : 0;
        bob += bend * 45;
        const up = Math.sin(flight * Math.PI);
        moveArm(farArm, -1.9, -0.4, up);
        moveArm(nearArm, 1.2, -0.4, up);
        break;
      }
    }
  }

  return {
    id: character.id, x, air, facing, scale, bob, lean, head,
    face: facePose(mine, t, seed, language),
    nearLeg: legPose(travelled, true, bob, 1 - walking),
    farLeg: legPose(travelled, false, bob, 1 - walking),
    nearArm, farArm,
  };
}

// --- Camera ------------------------------------------------------------------

const ZOOM: Record<Format['shape'], Record<Shot, number>> = {
  vertical: { wide: 1.5, medium: 1.95, close: 2.9 },
  widescreen: { wide: 1, medium: 1.6, close: 2.5 },
  square: { wide: 1.2, medium: 1.65, close: 2.6 },
};
const WIDE_Y: Record<Format['shape'], number> = { vertical: 650, widescreen: 540, square: 650 };

/**
 * Where the background sits in the world. Pictures are sized so their ground line
 * meets the characters' feet and the widest shot never sees past their edges.
 */
export function backgroundRect(project: Project, scene: Scene): Rect {
  const { background } = scene;
  if (background.kind === 'builtin') return { x: -600, y: -380, width: 3200, height: 1880 };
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
    (viewW * 1.15) / ratio,
  );
  const width = height * ratio;
  return { x: WORLD_CENTER.x - width / 2, y: GROUND - background.ground * height, width, height };
}

function shotPose(
  clip: ClipOf<'camera'> | null, characters: CharacterPose[], format: Format,
): CameraPose {
  const shot = clip?.shot ?? 'wide';
  const target = characters.find((c) => c.id === clip?.target);
  const zoom = ZOOM[format.shape][shot];
  let x = clip?.x ?? WORLD_CENTER.x;
  if (target) x = target.x;
  else if (clip?.x === undefined && characters.length > 0 && (format.shape !== 'widescreen' || shot !== 'wide')) {
    // Narrow frames cannot hold the whole street, so centre on whoever is there.
    const xs = characters.map((c) => c.x);
    x = (Math.min(...xs) + Math.max(...xs)) / 2;
  }
  const height = target?.scale ?? 1;
  const y = shot === 'wide' ? WIDE_Y[format.shape]
    : shot === 'medium' ? GROUND - 300 * height
      : GROUND - (FACE_HEIGHT - 45) * height;
  return { x, y, zoom };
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

function cameraPose(clips: PlacedClip[], characters: CharacterPose[], bounds: Rect, format: Format, t: number): CameraPose {
  let pose = keepInside(shotPose(null, characters, format), bounds, format);
  for (const { clip, start } of clips) {
    if (clip.type !== 'camera' || t < start) continue;
    const next = keepInside(shotPose(clip, characters, format), bounds, format);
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
  const characters = scene.cast.flatMap((entry) => {
    const character = project.characters.find((c) => c.id === entry.characterId);
    return character ? [characterPose(character, entry, clips, local, project.activeLanguage)] : [];
  });
  return {
    scene,
    camera: cameraPose(clips, characters, backgroundRect(project, scene), format, local),
    characters,
    cloudShift: local * 9,
    fade: fadeAt(layout.scenes, placed, local),
    flash: !!project.syncTest
      && syncTimes(layout.duration).some((s) => t >= s - 1e-6 && t < s + SYNC_LENGTH - 1e-6),
  };
}
