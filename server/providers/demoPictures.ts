/** The demo's things: a few simple shapes on the plain background that was asked for, with soft edges like a real picture's. */
import { png } from './demo.ts';

type Rgb = [number, number, number];
/** A shape as the distance to its edge, which is negative inside, in a picture that is 1 wide and 1 high. */
interface Shape { at: (x: number, y: number) => number; color: Rgb }

const OUTLINE: Rgb = [43, 34, 51];
const EDGE = 0.009;

const round = (cx: number, cy: number, r: number, color: Rgb): Shape => ({ color, at: (x, y) => Math.hypot(x - cx, y - cy) - r });
const box = (left: number, top: number, right: number, bottom: number, r: number, color: Rgb): Shape => ({
  color,
  at: (x, y) => {
    const dx = Math.abs(x - (left + right) / 2) - (right - left) / 2 + r;
    const dy = Math.abs(y - (top + bottom) / 2) - (bottom - top) / 2 + r;
    return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
  },
});
const polygon = (points: [number, number][], color: Rgb): Shape => ({
  color,
  at: (x, y) => {
    let far = Infinity;
    let inside = false;
    points.forEach(([ax, ay], i) => {
      const [bx, by] = points[(i + 1) % points.length];
      const t = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)));
      far = Math.min(far, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
      if ((ay > y) !== (by > y) && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
    });
    return inside ? -far : far;
  },
});

const GOLD: Rgb = [232, 178, 60];
const RED: Rgb = [178, 52, 60];
const GREEN: Rgb = [78, 150, 84];
const BROWN: Rgb = [138, 92, 58];
const TYRE: Rgb = [59, 52, 68];

/** From back to front. */
const THINGS: [RegExp, Shape[]][] = [
  [/\b(rock|cliff|mountain|boulder|stone)\b/i, [
    polygon([[0.08, 0.92], [0.14, 0.5], [0.2, 0.2], [0.34, 0.12], [0.62, 0.1], [0.78, 0.18], [0.84, 0.46], [0.93, 0.92]], [196, 138, 92]),
    polygon([[0.55, 0.9], [0.6, 0.45], [0.68, 0.17], [0.77, 0.21], [0.82, 0.48], [0.9, 0.9]], [168, 112, 74]),
    polygon([[0.2, 0.2], [0.34, 0.12], [0.62, 0.1], [0.78, 0.18], [0.6, 0.2], [0.4, 0.22]], GREEN),
  ]],
  [/\bclouds?\b/i, [
    round(0.3, 0.55, 0.15, [250, 236, 220]), round(0.5, 0.47, 0.2, [250, 236, 220]), round(0.71, 0.55, 0.14, [250, 236, 220]), box(0.16, 0.54, 0.85, 0.7, 0.07, [250, 236, 220]),
  ]],
  [/\b(tree|palm|bush|plant)s?\b/i, [
    box(0.46, 0.45, 0.54, 0.95, 0.02, BROWN), round(0.33, 0.36, 0.17, GREEN), round(0.67, 0.36, 0.17, GREEN), round(0.5, 0.24, 0.19, [96, 172, 98]),
  ]],
  [/\b(throne|chair|seat)\b/i, [
    box(0.27, 0.7, 0.33, 0.94, 0.01, GOLD), box(0.67, 0.7, 0.73, 0.94, 0.01, GOLD), box(0.28, 0.1, 0.72, 0.72, 0.06, GOLD), box(0.35, 0.18, 0.65, 0.6, 0.04, RED),
    box(0.24, 0.58, 0.76, 0.74, 0.03, RED), box(0.2, 0.46, 0.27, 0.74, 0.03, GOLD), box(0.73, 0.46, 0.8, 0.74, 0.03, GOLD), round(0.5, 0.1, 0.05, RED),
  ]],
  [/\b(cars?|lamborghini|ferrari|taxi|truck|van)\b/i, [
    polygon([[0.22, 0.5], [0.36, 0.34], [0.64, 0.34], [0.78, 0.5]], [207, 233, 245]), polygon([[0.04, 0.68], [0.06, 0.54], [0.24, 0.49], [0.78, 0.49], [0.95, 0.57], [0.96, 0.68]], [242, 190, 50]),
    round(0.25, 0.69, 0.09, TYRE), round(0.25, 0.69, 0.04, [217, 217, 222]), round(0.75, 0.69, 0.09, TYRE), round(0.75, 0.69, 0.04, [217, 217, 222]),
  ]],
];
const VASE = [box(0.42, 0.12, 0.58, 0.4, 0.03, [92, 140, 190]), round(0.5, 0.6, 0.26, [92, 140, 190]), box(0.36, 0.84, 0.64, 0.9, 0.02, GOLD), box(0.38, 0.1, 0.62, 0.16, 0.02, GOLD)];

/** A picture of a thing, if the prompt asks for a plain background. */
export function demoThing(prompt: string): Buffer | undefined {
  const [, hex] = prompt.match(/exactly #([0-9a-f]{6})/) ?? [];
  if (!hex) return undefined;
  const back = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
  // The first words say what it is; the rest is about how to paint it.
  const shapes = THINGS.find(([word]) => word.test(prompt.split(/[.\n]/)[0]))?.[1] ?? VASE;
  const colorAt = (x: number, y: number): Rgb => {
    for (let i = shapes.length - 1; i >= 0; i -= 1) {
      const d = shapes[i].at(x, y);
      if (d < EDGE) return d > -EDGE ? OUTLINE : shapes[i].color;
    }
    return back;
  };
  const size = 640;
  const half = 0.5 / size;
  return png(size, size, (x, y) => {
    const near = [colorAt(x, y), colorAt(x + half, y), colorAt(x, y + half), colorAt(x + half, y + half)];
    return [0, 1, 2].map((i) => Math.round(near.reduce((sum, c) => sum + c[i], 0) / 4)) as Rgb;
  });
}
