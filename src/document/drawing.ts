/**
 * Drawings made of simple shapes. AI writes them, but only what passes the checks
 * here is ever kept: numbers, colours and curves, and nothing that could act or
 * load something, as SVG text could.
 */
import { z } from 'zod';
import { pointsOn, readPath } from './path.ts';

export const MAX_SHAPES = 150;
export const MAX_COLORS = 16;
const MAX_PATH = 5000;
/** All shapes together, written out. */
const MAX_SIZE = 80_000;

const at = z.number().min(-10_000).max(10_000);
const length = z.number().gt(0).max(20_000);
const colorName = z.string().regex(/^[a-z][a-z0-9 _-]{0,30}$/i, 'must be a short name');
const hex = z.string().regex(/^#[0-9a-f]{6}$/i, 'must be a colour such as #e8543f');
/** A colour, or the name of one of the drawing's own. Null leaves that part out. */
const paint = z.string().regex(/^(#[0-9a-f]{6}|[a-z][a-z0-9 _-]{0,30})$/i, 'must be the name of a colour, or one such as #e8543f').nullable();
const base = { id: z.string().min(1).max(60), fill: paint, stroke: paint, strokeWidth: z.number().min(0).max(2000) };

export const shapeSchema = z.discriminatedUnion('type', [
  z.object({
    ...base, type: z.literal('path'),
    d: z.string().max(MAX_PATH).superRefine((d, context) => {
      try {
        if (readPath(d).some(([, ...n]) => n.some((v) => !(Math.abs(v) <= 10_000)))) throw new Error('the path goes too far out');
      } catch (error) {
        context.addIssue({ code: 'custom', message: (error as Error).message });
      }
    }),
  }),
  z.object({ ...base, type: z.literal('circle'), cx: at, cy: at, r: length }),
  z.object({ ...base, type: z.literal('ellipse'), cx: at, cy: at, rx: length, ry: length }),
  /** `corner` is the radius of its corners. */
  z.object({ ...base, type: z.literal('rect'), x: at, y: at, width: length, height: length, corner: z.number().min(0).max(10_000) }),
  z.object({ ...base, type: z.literal('polygon'), points: z.array(at).min(6).max(400).refine((p) => p.length % 2 === 0, 'needs a y for every x') }),
]);
export type Shape = z.infer<typeof shapeSchema>;

const viewSchema = z.object({ x: z.number(), y: z.number(), width: length, height: length });
export type View = z.infer<typeof viewSchema>;

export const drawingSchema = z.object({
  /** The part of its coordinates that the shapes fill, outlines included. */
  view: viewSchema,
  colors: z.record(colorName, hex).refine((c) => Object.keys(c).length <= MAX_COLORS, `has more than ${MAX_COLORS} colours`),
  /** From back to front. */
  shapes: z.array(shapeSchema).min(1).max(MAX_SHAPES),
}).superRefine(({ colors, shapes }, context) => {
  const ids = new Set<string>();
  shapes.forEach((shape, i) => {
    const issue = (key: string, message: string) => context.addIssue({ code: 'custom', path: ['shapes', i, key], message });
    if (ids.has(shape.id)) issue('id', `"${shape.id}" is used twice`);
    ids.add(shape.id);
    for (const key of ['fill', 'stroke'] as const) {
      const value = shape[key];
      if (value !== null && !value.startsWith('#') && !Object.hasOwn(colors, value)) issue(key, `"${value}" is not one of the colours`);
    }
    if (!shape.fill && (!shape.stroke || shape.strokeWidth === 0)) issue('fill', 'has neither a fill nor an outline');
  });
  if (JSON.stringify(shapes).length > MAX_SIZE) context.addIssue({ code: 'custom', path: ['shapes'], message: 'The drawing is too detailed' });
});
export type Drawing = z.infer<typeof drawingSchema>;

export const colorOf = ({ colors }: Pick<Drawing, 'colors'>, value: string): string => (value.startsWith('#') ? value : colors[value] ?? '#000000');
export const ratioOf = ({ view }: Drawing): number => view.width / view.height;

/** The smallest box around the shapes, so that a thing stands on its lowest point instead of floating over an empty margin. */
export function viewOf(shapes: Shape[]): View {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const s of shapes) {
    const edge = s.stroke ? s.strokeWidth / 2 : 0;
    const points: [number, number][] = s.type === 'path' ? pointsOn(readPath(s.d))
      : s.type === 'polygon' ? s.points.flatMap((x, i): [number, number][] => (i % 2 ? [] : [[x, s.points[i + 1]]]))
        : s.type === 'rect' ? [[s.x, s.y], [s.x + s.width, s.y + s.height]]
          : s.type === 'circle' ? [[s.cx - s.r, s.cy - s.r], [s.cx + s.r, s.cy + s.r]]
            : [[s.cx - s.rx, s.cy - s.ry], [s.cx + s.rx, s.cy + s.ry]];
    for (const [x, y] of points) {
      left = Math.min(left, x - edge);
      right = Math.max(right, x + edge);
      top = Math.min(top, y - edge);
      bottom = Math.max(bottom, y + edge);
    }
  }
  const round = (v: number) => +v.toFixed(3);
  return { x: round(left), y: round(top), width: round(right - left), height: round(bottom - top) };
}

// --- What AI sends -----------------------------------------------------------

const writtenColor = z.object({ name: z.string(), hex: z.string().describe('Such as #e8543f') });
const writtenShape = z.object({
  id: z.string().describe('What it is, such as "left-wheel"'),
  type: z.enum(['path', 'circle', 'ellipse', 'rect', 'polygon']),
  d: z.string().nullable().describe('Only for a path: SVG path data'),
  numbers: z.array(z.number()).nullable().describe('For the others. circle: cx, cy, r. ellipse: cx, cy, rx, ry. rect: x, y, width, height, corner radius. polygon: x1, y1, x2, y2, and so on'),
  fill: z.string().nullable().describe('Name of a colour, or null for none'),
  stroke: z.string().nullable().describe('Name of a colour for the outline, or null for none'),
  strokeWidth: z.number().nullable(),
});
type WrittenShape = z.infer<typeof writtenShape>;

export const drawingReply = z.object({ colors: z.array(writtenColor), shapes: z.array(writtenShape).describe('From back to front') });
export const redrawingReply = z.object({
  colors: z.array(writtenColor).describe('Only colours that are new or change'),
  set: z.array(writtenShape.extend({
    above: z.string().nullable().describe('Id of the shape it goes directly on top of. Null for a new shape puts it behind everything, and for a changed one leaves it where it is'),
  })).describe('Only shapes that are new or change, each complete'),
  remove: z.array(z.string()).describe('Ids of shapes to take away'),
});
export type DrawingReply = z.infer<typeof drawingReply>;
export type RedrawingReply = z.infer<typeof redrawingReply>;

export interface Problem { path: PropertyKey[]; message: string }
export type Checked = { drawing: Drawing } | { problems: Problem[] };

const fullHex = (value: string) => (/^#[0-9a-f]{3}$/i.test(value) ? `#${[...value.slice(1)].map((c) => c + c).join('')}` : value).toLowerCase();
const paintOf = (value: string | null) => {
  const plain = value?.trim() ?? '';
  return plain === '' || /^(none|transparent|null)$/i.test(plain) ? null : plain.startsWith('#') ? fullHex(plain) : plain;
};
const NUMBERS: Record<Exclude<Shape['type'], 'path'>, (n: number) => boolean> = {
  circle: (n) => n === 3, ellipse: (n) => n === 4, rect: (n) => n === 4 || n === 5, polygon: (n) => n >= 6 && n % 2 === 0,
};

/** From the flat form AI fills in to the stored one. Only the parts that fit are filled; the schema finds the rest. */
function shapeOf(w: WrittenShape): { shape: Shape } | { message: string } {
  const stroke = paintOf(w.stroke);
  const common = { id: w.id.trim(), fill: paintOf(w.fill), stroke, strokeWidth: stroke ? w.strokeWidth ?? 3 : 0 };
  const n = w.numbers ?? [];
  if (w.type === 'path') return w.d ? { shape: { ...common, type: 'path', d: w.d.trim() } } : { message: 'A path needs d' };
  if (!NUMBERS[w.type](n.length)) return { message: `numbers does not fit a ${w.type}: it has ${n.length}` };
  switch (w.type) {
    case 'circle': return { shape: { ...common, type: 'circle', cx: n[0], cy: n[1], r: n[2] } };
    case 'ellipse': return { shape: { ...common, type: 'ellipse', cx: n[0], cy: n[1], rx: n[2], ry: n[3] } };
    case 'rect': return { shape: { ...common, type: 'rect', x: n[0], y: n[1], width: n[2], height: n[3], corner: n[4] ?? 0 } };
    case 'polygon': return { shape: { ...common, type: 'polygon', points: n } };
  }
}

const writtenOf = (s: Shape): WrittenShape => ({
  id: s.id, type: s.type, d: s.type === 'path' ? s.d : null, fill: s.fill, stroke: s.stroke, strokeWidth: s.stroke ? s.strokeWidth : null,
  numbers: s.type === 'path' ? null : s.type === 'circle' ? [s.cx, s.cy, s.r] : s.type === 'ellipse' ? [s.cx, s.cy, s.rx, s.ry]
    : s.type === 'rect' ? [s.x, s.y, s.width, s.height, s.corner] : s.points,
});
/** A drawing in the form AI writes them in, for asking to change it. */
export const plainDrawing = ({ colors, shapes }: Drawing): DrawingReply =>
  ({ colors: Object.entries(colors).map(([name, value]) => ({ name, hex: value })), shapes: shapes.map(writtenOf) });

/** Adds what the shapes imply and checks the whole. `pathOf` says where in the reply a shape came from. */
function finish(colors: Record<string, string>, shapes: Shape[], pathOf: (i: number) => PropertyKey[]): Checked {
  const checked = z.array(shapeSchema).min(1, 'Nothing is left to draw').max(MAX_SHAPES).safeParse(shapes);
  if (!checked.success) return { problems: checked.error.issues.map(({ path: [i, ...rest], message }) => ({ path: typeof i === 'number' ? [...pathOf(i), ...rest] : [], message })) };
  const used = new Set(shapes.flatMap((s) => [s.fill, s.stroke]));
  const view = viewOf(checked.data);
  const ratio = view.width / view.height;
  if (!(ratio > 0.02 && ratio < 50)) return { problems: [{ path: [], message: 'The drawing is only a thin line' }] };
  const result = drawingSchema.safeParse({ view, colors: Object.fromEntries(Object.entries(colors).filter(([name]) => used.has(name))), shapes: checked.data });
  if (result.success) return { drawing: result.data };
  return { problems: result.error.issues.map(({ path, message }) => ({ path: path[0] === 'shapes' && typeof path[1] === 'number' ? [...pathOf(path[1]), ...path.slice(2)] : path, message })) };
}

const namedColors = (written: { name: string; hex: string }[]) => written.map(({ name, hex: value }) => [name.trim(), fullHex(value.trim())]);

export function newDrawing({ colors, shapes }: DrawingReply): Checked {
  const read = shapes.map(shapeOf);
  const problems = read.flatMap((r, i): Problem[] => ('message' in r ? [{ path: ['shapes', i], message: r.message }] : []));
  if (problems.length) return { problems };
  return finish(Object.fromEntries(namedColors(colors)), read.flatMap((r) => ('shape' in r ? [r.shape] : [])), (i) => ['shapes', i]);
}

/** Applies a change that only names what is different, so everything else stays exactly as it was. */
export function changedDrawing(drawing: Drawing, { colors, set, remove }: RedrawingReply): Checked {
  const problems: Problem[] = [];
  const gone = new Set(remove.map((id) => id.trim()));
  for (const id of gone) if (!drawing.shapes.some((s) => s.id === id)) problems.push({ path: ['remove'], message: `There is no shape "${id}"` });
  let shapes = drawing.shapes.filter((s) => !gone.has(s.id));
  const from = new Map<string, number>();
  set.forEach((written, i) => {
    const read = shapeOf(written);
    if ('message' in read) return problems.push({ path: ['set', i], message: read.message });
    const { shape } = read;
    if (from.has(shape.id)) return problems.push({ path: ['set', i, 'id'], message: `"${shape.id}" is used twice` });
    from.set(shape.id, i);
    const place = shapes.findIndex((s) => s.id === shape.id);
    const above = written.above?.trim() || null;
    if (place >= 0 && (above === null || above === shape.id)) {
      shapes = shapes.with(place, shape);
      return undefined;
    }
    shapes = shapes.filter((s) => s.id !== shape.id);
    const under = shapes.findIndex((s) => s.id === above);
    if (above !== null && under < 0) return problems.push({ path: ['set', i, 'above'], message: `There is no shape "${above}"` });
    shapes = shapes.toSpliced(under + 1, 0, shape);
    return undefined;
  });
  if (problems.length) return { problems };
  const result = finish({ ...drawing.colors, ...Object.fromEntries(namedColors(colors)) }, shapes, (i) => {
    const source = from.get(shapes[i].id);
    return source === undefined ? [] : ['set', source];
  });
  return 'drawing' in result && JSON.stringify(result.drawing) === JSON.stringify(drawing) ? { problems: [{ path: [], message: 'Nothing in the drawing changed' }] } : result;
}

export interface Difference { added: number; changed: number; removed: number; recolored: number; same: number }
export function compareDrawings(before: Drawing, after: Drawing): Difference {
  const old = new Map(before.shapes.map((s) => [s.id, JSON.stringify(s)]));
  const kept = after.shapes.filter((s) => old.has(s.id));
  const changed = kept.filter((s) => old.get(s.id) !== JSON.stringify(s)).length;
  return {
    added: after.shapes.length - kept.length, changed, removed: before.shapes.length - kept.length, same: kept.length - changed,
    recolored: Object.entries(after.colors).filter(([name, value]) => Object.hasOwn(before.colors, name) && before.colors[name] !== value).length,
  };
}
