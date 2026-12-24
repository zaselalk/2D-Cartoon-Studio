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
export const partSchema = z.object({
  drawing: drawingSchema, /** What was asked for. */ about: z.string().max(2000), ...extras,
  /** The same seen from the front. Without it, whoever wears this cannot look at us. */
  front: z.object({ drawing: drawingSchema, behind: extras.behind, hides: extras.hides }).optional(),
});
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

/** From the front there is as much room on one side as on the other. */
const frontLimits = (slot: PartSlot) => ({ ...PART_LIMITS[slot], right: -PART_LIMITS[slot].left });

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

const seenFromFront = z.object({ shapes: drawingReply.shape.shapes, behind, hides: hides.nullable() });
export const partReply = drawingReply.extend({ behind, hides: hides.nullable(), sleeves: sleeves.nullable(), front: seenFromFront.describe('The same once more, seen straight from the front, with the same colours') });
/** For one that is only drawn from the side. */
export const frontReply = seenFromFront.extend({ colors: drawingReply.shape.colors.describe('Only colours that the side view does not have') });
export const repartReply = redrawingReply.extend({
  behind: behind.nullable().describe('All ids of shapes behind the head, if that changes. Null leaves it as it is'),
  hides: hides.nullable().describe('Only if that changes. Null leaves it as it is'),
  sleeves: sleeves.nullable().describe('Only if that changes. Null leaves it as it is'),
  front: z.object({
    set: redrawingReply.shape.set, remove: redrawingReply.shape.remove,
    behind: behind.nullable().describe('Null leaves it as it is'), hides: hides.nullable().describe('Null leaves it as it is'),
  }).nullable().describe('The same change to the view from the front. Null if there is no such view, or nothing but colours changes in it'),
});
export type PartReply = z.infer<typeof partReply>;
export type RepartReply = z.infer<typeof repartReply>;
export type FrontReply = z.infer<typeof frontReply>;

type Extras = Pick<PartReply, 'behind' | 'hides' | 'sleeves'>;
export type CheckedPart = { part: Part } | { problems: Problem[] };

type View = Pick<Part, 'drawing' | 'behind' | 'hides'>;
/** Checks that one view of a part can be worn, and fits what comes with it to its shapes. */
function fitted(slot: PartSlot, drawing: Drawing, back: string[], edge: Extras['hides'], side: boolean): { view: View } | { problems: Problem[] } {
  const { view } = drawing;
  const limit = side ? PART_LIMITS[slot] : frontLimits(slot);
  const [right, bottom] = [view.x + view.width, view.y + view.height];
  const problem = (message: string) => ({ problems: [{ path: ['shapes'], message }] });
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
  return { view: {
    drawing, ...(hidden.length ? { behind: hidden } : {}), ...(slot === 'hat' && edge ? { hides: { left: clamp(edge.left), right: clamp(edge.right) } } : {}),
  } };
}

/** Puts the views of a part together with what the arms wear. */
function wearable(slot: PartSlot, { drawing, ...seen }: View, front: View | undefined, about: string, arms: Extras['sleeves'], colors: { name: string; hex: string }[]): CheckedPart {
  const name = arms?.color.trim() ?? '';
  const color = /^#[0-9a-f]{6}$/i.test(name) || Object.hasOwn(drawing.colors, name) || name === 'top' ? name : colors.find((c) => c.name.trim() === name)?.hex.trim();
  if (slot === 'top' && arms && arms.length !== 'none' && !color) return { problems: [{ path: ['sleeves', 'color'], message: `"${name}" is not one of the colours` }] };
  const made = partSchema.safeParse({
    drawing, about: about.slice(0, 2000), ...seen, ...(front ? { front } : {}),
    ...(slot === 'top' ? { sleeves: { length: arms?.length ?? 'short', color: color || 'top' } } : {}),
  });
  return made.success ? { part: made.data } : { problems: made.error.issues.map(({ path, message }) => ({ path, message })) };
}

/** Says that a problem is in the view from the front. */
const inFront = (problems: Problem[]): { problems: Problem[] } => ({ problems: problems.map(({ path, message }) => ({ path: ['front', ...path], message })) });
function newFront(slot: PartSlot, reply: Omit<FrontReply, 'colors'>, colors: FrontReply['colors']): { view: View } | { problems: Problem[] } {
  const made = newDrawing({ colors, shapes: reply.shapes });
  return 'problems' in made ? made : fitted(slot, made.drawing, reply.behind, reply.hides, false);
}

export function newPart(slot: PartSlot, about: string, reply: PartReply): CheckedPart {
  const made = newDrawing(reply);
  if ('problems' in made) return made;
  const side = fitted(slot, made.drawing, reply.behind, reply.hides, true);
  if ('problems' in side) return side;
  const front = newFront(slot, reply.front, reply.colors);
  return 'problems' in front ? inFront(front.problems) : wearable(slot, side.view, front.view, about, reply.sleeves, reply.colors);
}

/** Adds the view from the front to a part that was only drawn from the side, which stays as it is. */
export function withFront(slot: PartSlot, part: Part, reply: FrontReply): CheckedPart {
  const own = Object.entries(part.drawing.colors).map(([name, hex]) => ({ name, hex }));
  // What the side view has keeps its colour, whatever comes back.
  const front = newFront(slot, reply, [...reply.colors, ...own]);
  return 'problems' in front ? front : { part: { ...part, front: front.view } };
}

/** Applies a change that only names what is different. */
export function changedPart(slot: PartSlot, part: Part, reply: RepartReply): CheckedPart {
  const redrawn = (drawing: Drawing, change: Pick<RepartReply, 'set' | 'remove'>) =>
    (reply.colors.length + change.set.length + change.remove.length > 0 ? changedDrawing(drawing, { colors: reply.colors, ...change }) : { drawing });
  const made = redrawn(part.drawing, { set: reply.set, remove: reply.remove });
  if ('problems' in made) return made;
  const side = fitted(slot, made.drawing, reply.behind ?? part.behind ?? [], reply.hides ?? part.hides ?? null, true);
  if ('problems' in side) return side;
  let front = part.front;
  if (front) {
    const { set = [], remove = [], behind: back, hides: edge } = reply.front ?? {};
    // A new shape may take its colour from the side view.
    const drawn = redrawn(set.length ? { ...front.drawing, colors: { ...part.drawing.colors, ...front.drawing.colors } } : front.drawing, { set, remove });
    if ('problems' in drawn) return inFront(drawn.problems);
    const seen = fitted(slot, drawn.drawing, back ?? front.behind ?? [], edge ?? front.hides ?? null, false);
    if ('problems' in seen) return inFront(seen.problems);
    front = seen.view;
  }
  const result = wearable(slot, side.view, front, part.about, reply.sleeves ?? part.sleeves ?? null, reply.colors);
  return 'part' in result && JSON.stringify(result.part) === JSON.stringify(partSchema.parse(part)) ? { problems: [{ path: [], message: 'Nothing changed' }] } : result;
}

/** Gives one of its colours another value, from every side. */
export function recolored(part: Part, name: string, value: string): Part {
  const paint = (drawing: Drawing): Drawing => (Object.hasOwn(drawing.colors, name) ? { ...drawing, colors: { ...drawing.colors, [name]: value } } : drawing);
  return { ...part, drawing: paint(part.drawing), ...(part.front ? { front: { ...part.front, drawing: paint(part.front.drawing) } } : {}) };
}

export const withPart = (parts: Parts | undefined, slot: PartSlot, part: Part | null): Parts | undefined => {
  const { [slot]: _, ...rest } = parts ?? {};
  const next: Parts = part ? { ...rest, [slot]: part } : rest;
  return Object.keys(next).length ? next : undefined;
};
