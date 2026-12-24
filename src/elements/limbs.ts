/** What a puppet is put together from, whichever way it looks. */
import { Container, Graphics } from 'pixi.js';
import { inColorsOf, type Part, PART_SPACE, type PartSlot } from '../document/parts';
import type { Look, MouthShape } from '../document/schema';
import { buildDrawing } from './drawing';

export const OUTLINE = { width: 5, color: 0x2b2233 };

/** The same colour in shadow, for limbs on the far side. */
export function shade(color: string, amount = 0.76): number {
  const n = parseInt(color.slice(1), 16);
  const part = (shift: number) => Math.round(((n >> shift) & 255) * amount) << shift;
  return part(16) | part(8) | part(0);
}

export interface Limb { root: Container; lower: Container; end: Container }

/** Upper and lower segment hanging down from a joint, with a hand or foot at the end. */
export function makeLimb(len1: number, len2: number, w: number, c1: number | string, c2: number | string, end: Graphics): Limb {
  const root = new Container();
  const lower = new Container({ y: len1 });
  const endHolder = new Container({ y: len2 });
  endHolder.addChild(end);
  const segment = (len: number, color: number | string) =>
    new Graphics().roundRect(-w / 2, -w / 2, w, len + w, w / 2).fill(color).stroke(OUTLINE);
  lower.addChild(endHolder, segment(len2, c2));
  root.addChild(lower, segment(len1, c1));
  return { root, lower, end: endHolder };
}

export const setLimb = (limb: Limb, upper: number, lower: number, end = 0) => {
  limb.root.rotation = upper;
  limb.lower.rotation = lower;
  limb.end.rotation = end;
};

/** What AI drew, where it is worn. */
export function buildPart(slot: PartSlot, part: Pick<Part, 'drawing' | 'behind'>, look: Look, stretch = 1): { back: Container; front: Container } {
  const { y, scale } = PART_SPACE[slot];
  const drawing = inColorsOf(part.drawing, look);
  const { view, shapes } = drawing;
  const layer = (behind: boolean) => {
    const root = new Container();
    const own = shapes.filter((s) => (part.behind?.includes(s.id) ?? false) === behind);
    if (own.length === 0) return root;
    const { body, height } = buildDrawing({ ...drawing, shapes: own }, stretch);
    body.scale.set((scale * view.height) / height);
    body.position.set(view.x * scale * stretch, y + view.y * scale);
    root.addChild(body);
    return root;
  };
  return { back: layer(true), front: layer(false) };
}

/** Hair, cut off where a hat covers it. */
export const hairUnder = (hair: { back: Container; front: Container }, edge: Part['hides']): Container[] => [hair.back, hair.front].map((x) => (edge ? underHat(x, edge) : x));

/** Shows only the hair below the edge of a hat. */
function underHat(hair: Container, { left, right }: NonNullable<Part['hides']>): Container {
  const { y, scale } = PART_SPACE.hat;
  // The edge at 100 to each side, carried on far past the head.
  const at = (x: number) => y + ((left + right) / 2 + ((right - left) / 200) * x) * scale;
  const mask = new Graphics().poly([-900 * scale, at(-900), 900 * scale, at(900), 900 * scale, 2000, -900 * scale, 2000]).fill(0xffffff);
  const root = new Container();
  root.addChild(hair, mask);
  hair.mask = mask;
  return root;
}

/** Width, height, and what shows inside, for each lip-sync shape. */
const MOUTHS: Record<Exclude<MouthShape, 'X'>, { w: number; h: number; teeth?: boolean; tongue?: boolean }> = {
  A: { w: 24, h: 0 },
  B: { w: 26, h: 8, teeth: true },
  C: { w: 26, h: 17, tongue: true },
  D: { w: 30, h: 28, teeth: true, tongue: true },
  E: { w: 21, h: 20, tongue: true },
  F: { w: 13, h: 13 },
  G: { w: 24, h: 9, teeth: true },
  H: { w: 25, h: 19, teeth: true, tongue: true },
};

export function drawMouth(g: Graphics, shape: MouthShape, smile: number, even = false): void {
  g.clear();
  if (shape === 'X') {
    // Corners rise and the middle drops for a smile; the reverse for a frown.
    if (even) g.moveTo(-19, -6 * smile).quadraticCurveTo(0, 15 * smile, 19, -6 * smile);
    else g.moveTo(-17, -5 * smile).quadraticCurveTo(2, 14 * smile, 19, -7 * smile);
    g.stroke({ ...OUTLINE, cap: 'round' });
    return;
  }
  const { w, h, teeth, tongue } = MOUTHS[shape];
  if (h === 0) {
    g.moveTo(-w / 2, 0).quadraticCurveTo(0, 5 * smile, w / 2, 0).stroke({ ...OUTLINE, cap: 'round' });
    return;
  }
  const r = Math.min(w, h) / 2;
  g.roundRect(-w / 2, -h / 2, w, h, r).fill(0x6b1f2a);
  if (tongue) g.ellipse(0, h / 2 - h * 0.18, w * 0.3, h * 0.2).fill(0xe0736f);
  if (teeth) g.roundRect(-w / 2 + 3, -h / 2 + 1, w - 6, Math.max(4, h * 0.25), 2).fill(0xffffff);
  g.roundRect(-w / 2, -h / 2, w, h, r).stroke({ ...OUTLINE, width: 4 });
}
