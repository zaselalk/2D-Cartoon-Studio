/** When something is in view, and how far it is through arriving or leaving. */
import type { ClipOf, Effect } from '../document/schema.ts';
import type { PlacedClip } from '../document/layout.ts';
import { ramp } from './world.ts';

/** Seconds an arrival or departure takes, unless the clip is very short. */
const EFFECT_LENGTH = 0.35;

export interface Shown {
  alpha: number;
  /** Size while popping in or out; 1 at rest. */
  pop: number;
  /** 0 at rest, 1 fully slid away. */
  slide: number;
  /** The stretch of the scene it is shown for. */
  from: number;
  to: number;
}

/** Overshoots a little before settling, from 0 to 1. */
const spring = (k: number) => 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2;

export function shownAt(clips: PlacedClip[], t: number, duration: number): Shown | null {
  const shows = clips.filter((c): c is PlacedClip<ClipOf<'show'>> => c.clip.type === 'show');
  const rest = { alpha: 1, pop: 1, slide: 0 };
  if (shows.length === 0) return { ...rest, from: 0, to: duration };
  const now = shows.findLast((c) => t >= c.start - 1e-6 && t < c.end - 1e-6);
  if (!now) return null;
  const length = Math.min(EFFECT_LENGTH, now.duration / 3);
  const result: Shown = { ...rest, from: now.start, to: now.end };
  /** `k` goes from 0, out of view, to 1. */
  const apply = (effect: Effect, k: number) => {
    if (effect === 'none' || k >= 1) return;
    if (effect === 'pop') result.pop *= Math.max(0, spring(k));
    if (effect === 'slide') result.slide = Math.max(result.slide, 1 - k);
    result.alpha *= effect === 'pop' ? Math.min(1, k * 3) : k;
  };
  apply(now.clip.enter, ramp(t, now.start, now.start + length));
  apply(now.clip.exit, 1 - ramp(t, now.end - length, now.end));
  return result;
}
