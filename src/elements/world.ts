/** Measurements and small sums shared by everything that is posed or drawn. */
import type { PlacedClip } from '../document/layout.ts';

/** Middle of the painted world; distant layers shift relative to this point. */
export const WORLD_CENTER = { x: 960, y: 540 };
/** Height of the characters' feet. */
export const GROUND = 890;
/** How tall an adult is, in world units. Things are measured against this. */
export const PERSON = 500;

export interface CameraPose { x: number; y: number; zoom: number }
export interface Rect { x: number; y: number; width: number; height: number }

export const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
export const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
/** Smooth 0 to 1 ramp between two times. */
export const ramp = (t: number, from: number, to: number) => {
  if (to <= from) return t >= from ? 1 : 0;
  const k = clamp((t - from) / (to - from), 0, 1);
  return k * k * (3 - 2 * k);
};
/** Repeatable stand-in for randomness, 0 to 1. */
export const noise = (seed: number, n: number) => {
  const v = Math.sin(seed * 12.9898 + n * 78.233) * 43758.5453;
  return v - Math.floor(v);
};
export const seedOf = (text: string) => [...text].reduce((sum, c) => (sum * 31 + c.charCodeAt(0)) % 9973, 7);

/** Rises at the start of a clip and falls at its end. */
export const envelope = (t: number, { start, end, duration }: PlacedClip) => {
  const edge = Math.min(0.4, duration / 3);
  return ramp(t, start, start + edge) * (1 - ramp(t, end - edge, end));
};

/** How far something at a depth shifts to follow the camera, which is what makes it look near or far. */
export const depthShift = (depth: number, camera: CameraPose) => (camera.x - WORLD_CENTER.x) * depth;

/** How much higher in the picture the ground is where something far away stands. Below 0 for what is nearer than the characters. */
export const groundRise = (depth: number) => depth * (depth > 0 ? 60 : 130);

/** How far from their usual line people can stand: nearer to us below 0, farther away above it. */
export const PEOPLE_DEPTH = [-0.4, 0.8] as const;
/** How large someone looks at a depth, compared with someone at the usual line. */
export const depthSize = (depth: number) => 1 - depth * (depth > 0 ? 0.6 : 0.9);
/** How far it is to walk from depth 0 to depth 1. */
export const DEPTH_LENGTH = 700;
