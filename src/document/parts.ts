/**
 * Hair, hats and tops that AI draws for a character. Each is a drawing in a space
 * of its own, fixed to the head or the body, so nothing here is moved or resized:
 * where a shape is drawn is where it is worn.
 */
import { z } from 'zod';
import { BODY, FACE } from '../elements/body.ts';
import { changedDrawing, type Drawing, drawingReply, drawingSchema, newDrawing, type Problem, redrawingReply } from './drawing.ts';

export const PART_SLOTS = ['hair', 'hat', 'top'] as const;
export type PartSlot = (typeof PART_SLOTS)[number];

const line = z.number().min(-400).max(200);
const extras = {
  /** Shapes that go behind the head. */
  behind: z.array(z.string().max(60)).max(150).optional(),
  /** A hat's lower edge, at the back and at the front of the head. Hair above it is hidden. */
  hides: z.object({ left: line, right: line }).optional(),
  /** What the arms wear to match a top. The colour is one of the drawing's names, or a hex. */
  sleeves: z.object({ length: z.enum(['none', 'short', 'long']), color: z.string().max(60) }).optional(),
};
export const partSchema = z.object({ drawing: drawingSchema, /** What was asked for. */ about: z.string().max(2000), ...extras });
export const partsSchema = z.object({ hair: partSchema, hat: partSchema, top: partSchema }).partial();
export type Part = z.infer<typeof partSchema>;
export type Parts = z.infer<typeof partsSchema>;

/** Where 0, 0 of a part's drawing is, and how large one unit is, on the head or the body. */
export const PART_SPACE: Record<PartSlot, { y: number; scale: number }> = {
  hair: { y: FACE.y, scale: FACE.r / 100 },
  hat: { y: FACE.y, scale: FACE.r / 100 },
  top: { y: BODY.top, scale: 0.5 },
};
/** As far out as a part may go. */
export const PART_LIMITS: Record<PartSlot, { left: number; right: number; top: number; bottom: number }> = {
  hair: { left: -260, right: 200, top: -240, bottom: 430 },
  hat: { left: -320, right: 320, top: -420, bottom: 120 },
  top: { left: -180, right: 180, top: -40, bottom: 450 },
};

/** Colour names that always follow the character's look, so that its colour pickers keep working. */
const LOOK_COLORS = { hair: 'hair', skin: 'skin', top: 'top', trousers: 'bottom', shoes: 'shoes' } as const;
type LookColors = { [K in (typeof LOOK_COLORS)[keyof typeof LOOK_COLORS]]: string };
export const followsLook = (name: string): name is keyof typeof LOOK_COLORS => Object.hasOwn(LOOK_COLORS, name);
/** A part's drawing in the colours of whoever wears it. */
export const inColorsOf = (drawing: Drawing, look: LookColors): Drawing => ({
  ...drawing, colors: Object.fromEntries(Object.entries(drawing.colors).map(([name, hex]) => [name, followsLook(name) ? look[LOOK_COLORS[name]] : hex])),
});
export const sleeveColor = ({ drawing, sleeves }: Part, look: LookColors): string => {
  const color = sleeves?.color ?? 'top';
  return color.startsWith('#') ? color : inColorsOf({ ...drawing, colors: { top: look.top, ...drawing.colors } }, look).colors[color] ?? look.top;
};

// --- What AI sends -----------------------------------------------------------

const behind = z.array(z.string()).describe('Hair and hats: ids of the shapes that go behind the head. Otherwise empty');
const hides = z.object({ left: z.number(), right: z.number() }).describe('Hats: y of its lower edge at x -100 and at x 100. Hair above that line is hidden. Null for something that leaves the hair in view, and for everything that is not a hat');
const sleeves = z.object({ length: z.enum(['none', 'short', 'long']), color: z.string().describe('Name of a colour') }).describe('Tops: what the arms wear. Otherwise null');

export const partReply = drawingReply.extend({ behind, hides: hides.nullable(), sleeves: sleeves.nullable() });
export const repartReply = redrawingReply.extend({
  behind: behind.nullable().describe('All ids of shapes behind the head, if that changes. Null leaves it as it is'),
  hides: hides.nullable().describe('Only if that changes. Null leaves it as it is'),
  sleeves: sleeves.nullable().describe('Only if that changes. Null leaves it as it is'),
});
export type PartReply = z.infer<typeof partReply>;
export type RepartReply = z.infer<typeof repartReply>;

type Extras = Pick<PartReply, 'behind' | 'hides' | 'sleeves'>;
export type CheckedPart = { part: Part } | { problems: Problem[] };

/** Fits what comes with a drawing to its shapes, and checks that it can be worn. */
function wearable(slot: PartSlot, drawing: Drawing, about: string, { behind: back, hides: edge, sleeves: arms }: Extras, colors: { name: string; hex: string }[]): CheckedPart {
  const { view } = drawing;
  const limit = PART_LIMITS[slot];
  const [right, bottom] = [view.x + view.width, view.y + view.height];
  const problem = (message: string): CheckedPart => ({ problems: [{ path: ['shapes'], message }] });
  if (view.x < limit.left || right > limit.right || view.y < limit.top || bottom > limit.bottom) {
    return problem(`It goes from ${Math.round(view.x)} to ${Math.round(right)} across and ${Math.round(view.y)} to ${Math.round(bottom)} down, but must stay within ${limit.left} to ${limit.right} and ${limit.top} to ${limit.bottom}`);
  }
  if (slot === 'top') {
    if (view.x > -90 || right < 90 || bottom < 300) return problem('It does not cover the body, which goes from -100 to 100 across and down to 356');
  } else if (view.x > 0 || right < 0 || bottom < -110) return problem('It does not touch the head, whose top is at y -100');
  const known = new Set(drawing.shapes.map((s) => s.id));
  const hidden = slot === 'top' ? [] : [...new Set(back.map((x) => x.trim()))].filter((x) => known.has(x));
  if (hidden.length === known.size) return problem('Everything is behind the head, so nothing would be seen on it');
  const clamp = (v: number) => Math.round(Math.max(-400, Math.min(200, v)));
  const name = arms?.color.trim() ?? '';
  const color = /^#[0-9a-f]{6}$/i.test(name) || Object.hasOwn(drawing.colors, name) || name === 'top' ? name : colors.find((c) => c.name.trim() === name)?.hex.trim();
  if (slot === 'top' && arms && arms.length !== 'none' && !color) return { problems: [{ path: ['sleeves', 'color'], message: `"${name}" is not one of the colours` }] };
  const made = partSchema.safeParse({
    drawing, about: about.slice(0, 2000),
    ...(hidden.length ? { behind: hidden } : {}),
    ...(slot === 'hat' && edge ? { hides: { left: clamp(edge.left), right: clamp(edge.right) } } : {}),
    ...(slot === 'top' ? { sleeves: { length: arms?.length ?? 'short', color: color || 'top' } } : {}),
  });
  return made.success ? { part: made.data } : { problems: made.error.issues.map(({ path, message }) => ({ path, message })) };
}

export function newPart(slot: PartSlot, about: string, reply: PartReply): CheckedPart {
  const made = newDrawing(reply);
  return 'problems' in made ? made : wearable(slot, made.drawing, about, reply, reply.colors);
}

/** Applies a change that only names what is different. */
export function changedPart(slot: PartSlot, part: Part, reply: RepartReply): CheckedPart {
  const extra: Extras = { behind: reply.behind ?? part.behind ?? [], hides: reply.hides ?? part.hides ?? null, sleeves: reply.sleeves ?? part.sleeves ?? null };
  const drawn = reply.colors.length + reply.set.length + reply.remove.length > 0;
  const made = drawn ? changedDrawing(part.drawing, reply) : { drawing: part.drawing };
  if ('problems' in made) return made;
  const result = wearable(slot, made.drawing, part.about, extra, reply.colors);
  return 'part' in result && JSON.stringify(result.part) === JSON.stringify(part) ? { problems: [{ path: [], message: 'Nothing changed' }] } : result;
}

export const withPart = (parts: Parts | undefined, slot: PartSlot, part: Part | null): Parts | undefined => {
  const { [slot]: _, ...rest } = parts ?? {};
  const next: Parts = part ? { ...rest, [slot]: part } : rest;
  return Object.keys(next).length ? next : undefined;
};
