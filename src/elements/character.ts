/** People: they stand, walk, gesture, feel and speak. */
import { lineVersion, type PlacedClip } from '../document/layout.ts';
import { type Character, type ClipOf, type Expression, EXPRESSIONS, type Facing, type MouthShape, type Placed, type Project } from '../document/schema.ts';
import type { Kind, PoseContext } from './types.ts';
import { PART_SLOTS } from '../document/parts.ts';
import { clamp, DEPTH_LENGTH, depthSize, envelope, groundRise, lerp, noise, ramp, seedOf, WORLD_CENTER } from './world.ts';

const ACTION_WORDS: Record<ClipOf<'action'>['action'], string> = {
  walkTo: 'walk', turn: 'turn round', wave: 'wave', point: 'point', nod: 'nod', shakeHead: 'shake their head', jump: 'jump', cheer: 'cheer', think: 'think with a hand on the chin',
};

export const THIGH = 95;
export const SHIN = 95;
export const HIP_HEIGHT = 180;
export const HIP_SPREAD = 14;
const ANKLE_HEIGHT = 14;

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
  kind: 'character';
  id: string;
  /** Whoever is far away stands among the far pieces of the place, and whoever is near among the near ones. */
  layer: 'far' | 'behind' | 'cast' | 'near';
  x: number;
  /** See `depthShift`. Left out at the usual line. */
  depth?: number;
  /** How much higher than the usual ground they stand. Left out on it. */
  base?: number;
  /** Height above where they stand, for jumps. */
  air: number;
  facing: 1 | -1;
  /** Looks at us, with how far the head is nodded and turned, from -1 to 1. Without it, they are seen from the side. */
  front?: { nod: number; shake: number; /** How far each foot is lifted, while they walk towards us. */ steps?: [near: number, far: number] };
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

/** Steeper than this they would need a ladder, so the legs do not follow. */
const STEEPEST = 1.3;
/** Steps get shorter the steeper the way. */
const strideOn = (climb: number) => STRIDE * (1 - 0.4 * Math.min(1, Math.abs(climb)));
const LIFT = 38;
const phaseOf = (travelled: number, near: boolean, stride: number) => (travelled / stride + (near ? 0 : 0.5)) % 1;
const liftAt = (phase: number) => (phase < STANCE ? 0 : Math.sin(((phase - STANCE) / (1 - STANCE)) * Math.PI) * LIFT);

/** How a walk goes, besides how far: `length` is its whole way, `climb` how much of it is up or down, and `across` how much is sideways. */
interface Way { length: number; climb: number; across: number }

/**
 * Foot placement follows distance travelled, not time, so planted feet stay
 * still on the ground whatever the walking speed.
 */
function legPose(travelled: number, near: boolean, bob: number, settle: number, { length, climb, across }: Way): LegPose {
  const stride = strideOn(climb);
  const phase = phaseOf(travelled, near, stride);
  const reach = (stride * STANCE) / 2;
  let footX: number;
  let lift = 0;
  let pitch = 0;
  if (phase < STANCE) {
    footX = lerp(reach, -reach, phase / STANCE);
  } else {
    const swing = (phase - STANCE) / (1 - STANCE);
    footX = lerp(-reach, reach, swing * swing * (3 - 2 * swing));
    lift = Math.sin(swing * Math.PI) * LIFT;
    pitch = Math.sin(swing * Math.PI * 2) * 0.45;
  }
  if (climb) {
    // Each foot stays at the height of the step it was put on, and is raised further to clear the next one.
    lift = lift * (1 + Math.abs(climb) * 0.8) + climb * (clamp(travelled + footX, 0, length) - travelled);
    pitch *= 1 - Math.min(1, Math.abs(climb)) * 0.6;
  }
  const x = lerp(footX * across, near ? 18 : -18, settle);
  const up = lerp(lift, 0, settle) + Math.sin(settle * Math.PI) * (near ? 10 : 4);
  return solveLeg(x, HIP_HEIGHT - bob - ANKLE_HEIGHT - up, pitch * (1 - settle));
}

interface Travel {
  x: number;
  y: number;
  depth: number;
  way: Way;
  /** Walks towards us rather than across the picture. */
  nearing: boolean;
  facing: 1 | -1;
  /** Looks at us, unless they are walking. */
  front: boolean;
  /** Ground covered by the current or latest walk, in the character's own units. */
  travelled: number;
  /** 1 while striding, 0 while standing. */
  walking: number;
}

function travel(start: Placed, scale: number, clips: PlacedClip<ClipOf<'action'>>[], t: number): Travel {
  const moves = clips.filter(({ clip }) => clip.action === 'walkTo' || clip.action === 'turn');
  const state: Travel = { x: start.x, y: start.y ?? 0, depth: start.depth ?? 0, way: { length: 0, climb: 0, across: 1 }, nearing: false, facing: 1, front: false, travelled: 0, walking: 0 };
  const face = (to: Facing) => {
    state.front = to === 'viewer';
    // Whoever cannot look at us looks towards the middle instead.
    state.facing = to === 'viewer' ? (state.x > WORLD_CENTER.x ? -1 : 1) : to === 'right' ? 1 : -1;
  };
  face(start.facing);
  let wanted = state.front;
  moves.forEach(({ clip, start: from, duration, end }, i) => {
    if (t < from) return;
    if (clip.action === 'turn') {
      if (clip.facing) face(clip.facing);
      wanted = state.front;
      return;
    }
    const distance = (clip.toX ?? state.x) - state.x;
    const rise = (clip.toY ?? state.y) - state.y;
    const away = (clip.toDepth ?? state.depth) - state.depth;
    // The way along the ground, or straight up when there is no other.
    const along = away ? Math.hypot(distance, away * DEPTH_LENGTH) : Math.abs(distance);
    const length = along < 1 ? Math.abs(rise) : along;
    if (length < 1) return;
    // A new move interrupts one that is still going.
    const until = Math.min(end, moves[i + 1]?.start ?? Infinity);
    const done = walkProgress(Math.min(t, until) - from, Math.max(duration, 0.1));
    if (Math.abs(distance) >= 1) state.facing = distance > 0 ? 1 : -1;
    const before = scale * depthSize(state.depth);
    state.x += distance * done;
    state.y += rise * done;
    state.depth += away * done;
    // Steps shrink with whoever takes them.
    const size = away ? (before + scale * depthSize(state.depth)) / 2 : before;
    state.travelled = (length * done) / size;
    state.way = { length: length / size, climb: clamp(rise / length, -STEEPEST, STEEPEST), across: Math.abs(distance) / length };
    state.nearing = away < 0 && state.way.across < 0.5;
    // Whoever came up to us stays turned to us.
    if (state.nearing) wanted = true;
    // Legs only walk sideways, or straight towards us. Once there, they look at us again.
    state.front = wanted && t >= until + 0.2;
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

/** Whether everything they wear is drawn from the front too. */
export const canFaceUs = ({ parts }: Pick<Character, 'parts'>) => PART_SLOTS.every((slot) => !parts?.[slot] || !!parts[slot].front);

const findPicture = (project: Project, id: string) => project.elements.some((e) => e.id === id && e.kind === 'picture');

function characterPose(character: Character, { project, scene, placed: start, clips: mine, t, language }: PoseContext): CharacterPose {
  const actions = mine.filter((c): c is PlacedClip<ClipOf<'action'>> => c.clip.type === 'action');
  const seed = seedOf(character.id);
  const { x, y, depth, facing, front, travelled, walking, way, nearing } = travel(start, character.look.height, actions, t);
  const scale = character.look.height * depthSize(depth);
  const base = y + groundRise(depth);
  const steps = nearing && walking > 0 && canFaceUs(character);
  const looksAtUs = steps || (front && canFaceUs(character));

  const phase = travelled / strideOn(way.climb);
  const breath = Math.sin(t * 2.4 + seed) * 1.5;
  // Walking keeps the hips low so the legs can reach; standing straightens the knees.
  let bob = lerp(breath - 21, Math.cos(phase * Math.PI * 4) * -5, walking);
  // On stairs the lower foot has to reach the ground too.
  if (way.climb) bob += (Math.abs(way.climb) * strideOn(way.climb) * STANCE * walking) / 2.6;
  let lean = (0.05 + Math.max(0, way.climb) * 0.14) * walking;
  let head = 0.03 * Math.sin(phase * Math.PI * 4) * walking;
  let air = 0;
  let nod = 0;
  let shake = 0;
  // Seen from the front, arms swing towards us rather than to the sides.
  const swing = Math.cos(phase * Math.PI * 2) * (steps ? 0.1 : 0.55) * walking;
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
        nod = (0.4 + Math.sin(u * Math.PI * 4) * 0.6) * k;
        head += (0.06 + Math.sin(u * Math.PI * 4) * 0.1) * k;
        break;
      case 'shakeHead':
        shake = Math.sin(u * Math.PI * 5) * k;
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

  // From the front a nod and a shake move the face, where from the side they turn the head.
  if (looksAtUs) head -= nod * 0.16 + shake * 0.11;
  return {
    kind: 'character', id: character.id, x, air, facing, scale, bob, lean, head,
    // A picture behind the people hides the place, but none of them.
    layer: depth === 0 ? 'cast' : depth < 0 ? 'near' : scene.placed.some((c) => c.layer === 'behind' && findPicture(project, c.elementId)) ? 'behind' : 'far',
    ...(depth === 0 ? {} : { depth }), ...(base === 0 ? {} : { base }),
    ...(looksAtUs ? { front: { nod, shake, ...(steps ? { steps: [liftAt(phaseOf(travelled, true, STRIDE)) * walking, liftAt(phaseOf(travelled, false, STRIDE)) * walking] } : {}) } } : {}),
    face: facePose(mine, t, seed, language),
    nearLeg: legPose(travelled, true, bob, 1 - walking, way),
    farLeg: legPose(travelled, false, bob, 1 - walking, way),
    nearArm, farArm,
  };
}

export const character: Kind<'character'> = {
  label: 'Character',
  icon: 'character',
  can: { speak: true, act: true, feel: true },
  staged: true,
  pose: characterPose,
  told: `People: simple 2D puppets standing on the ground, seen from the side, or from the front when they look at us ("viewer"). They can stand and walk nearer to us or farther away, where they look smaller, and stand on top of something, and walk up or down stairs, a slope or a hill. They cannot climb ladders, fly or fall. All they can do: ${Object.values(ACTION_WORDS).join(', ')}. Their faces can be ${EXPRESSIONS.join(', ')}. Mouths move by themselves while they speak. They cannot hold or touch things, sit, lie down, fight, or change clothes.`,
};
