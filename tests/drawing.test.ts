import { GraphicsPath } from 'pixi.js';
import { describe, expect, it, vi } from 'vitest';
import { askDrawing, askRedrawing } from '../server/drawings';
import { demoStory } from '../server/providers/demoStory';
import { thingsToMake } from '../src/ai/needs';
import {
  changedDrawing, type Checked, compareDrawings, type Drawing, drawingSchema, type DrawingReply, newDrawing, plainDrawing, ratioOf, type RedrawingReply,
} from '../src/document/drawing';
import { addAsset, addElement, describeElement, keepDrawing, updateElement } from '../src/document/edit';
import { areasOf, pointsOn, readPath, writePath } from '../src/document/path';
import { projectSchema, type Project } from '../src/document/schema';
import { starterProject } from '../src/document/templates';
import { findElement } from '../src/elements';
import type { ThingPose } from '../src/elements/thing';
import { evaluate } from '../src/evaluate';
import { OpenProject } from '../src/projectStore';

const CAR = demoStory('drawing', {}) as DrawingReply;
const made = (c: Checked): Drawing => { if ('problems' in c) throw new Error(JSON.stringify(c.problems)); return c.drawing; };
const problems = (c: Checked) => ('problems' in c ? c.problems.map((p) => `${p.path.join('.')}: ${p.message}`) : []);
const car = made(newDrawing(CAR));
type Written = DrawingReply['shapes'][number];
const shape = (s: Partial<Written>): Written => ({ id: 'a', type: 'circle', d: null, numbers: [50, 50, 40], fill: 'body', stroke: null, strokeWidth: null, ...s });
const drawn = (...shapes: Partial<Written>[]) => newDrawing({ colors: [{ name: 'body', hex: '#ff0000' }], shapes: shapes.map(shape) });
const path = (d: string) => drawn({ type: 'path', d, numbers: null });
const change = (r: Partial<RedrawingReply>): RedrawingReply => ({ colors: [], set: [], remove: [], ...r });

describe('paths', () => {
  it('measures every command as Pixi does', () => {
    for (const d of [
      'M10 10H90V60H10Z', 'm10 10 h80 v50 h-80 z', 'M10 80C40 10 65 10 95 80S150 150 180 80', 'M10 80Q52.5 10 95 80T180 80',
      'M10 315L110 215A30 50 0 0 1 162.55 162.45L172.55 152.45A30 50 -45 0 1 215.1 109.9L315 10', 'M80 80A45 45 0 0 0 125 125L125 80Z', 'M230 80a45 45 0 1 0 45 45l0 -45z',
      'M0 0 10 0 10 10', 'M5 5l10 0z m20 20 l5 5',
    ]) {
      const points = pointsOn(readPath(d));
      const [xs, ys] = [points.map((p) => p[0]), points.map((p) => p[1])];
      const { minX, maxX, minY, maxY } = new GraphicsPath(d).bounds;
      [[Math.min(...xs), minX], [Math.max(...xs), maxX], [Math.min(...ys), minY], [Math.max(...ys), maxY]].forEach(([a, b]) => expect(Math.abs(a - b), d).toBeLessThan(1));
      expect(readPath(writePath(readPath(d))).length).toBe(readPath(d).length);
    }
  });

  it('reads arc flags written without spaces', () => expect(readPath('M10 10a5 5 0 0110 0')).toEqual(readPath('M10 10a5 5 0 0 1 10 0')));

  it('goes on from the start of a closed outline', () => expect(readPath('M10 10H20V20Zl5 5').slice(-2)).toEqual([['M', 10, 10], ['L', 15, 15]]));

  it('finds holes, also where they touch the edge or lie next to each other', () => {
    const square = (x: number, y: number, size: number) => `M${x} ${y}h${size}v${size}h-${size}z`;
    const areas = (...d: string[]) => areasOf(readPath(d.join(''))).map(({ outline, holes }) => [outline[0].slice(1), holes.filter(([k]) => k === 'M').map((m) => m.slice(1))]);
    expect(areas(square(0, 0, 100), square(40, 60, 40), square(10, 10, 20))).toEqual([[[0, 0], [[40, 60], [10, 10]]]]);
    expect(areas(square(40, 60, 40), square(0, 0, 100))).toEqual([[[0, 0], [[40, 60]]]]);
    expect(areas(square(0, 0, 100), square(10, 10, 80), square(30, 30, 20))).toEqual([[[0, 0], [[10, 10]]], [[30, 30], []]]);
    expect(areas(square(0, 0, 40), square(60, 0, 40), square(70, 10, 10))).toEqual([[[0, 0], []], [[60, 0], [[70, 10]]]]);
  });

  it('refuses what is not a path', () => {
    for (const d of ['', 'L10 10', 'M10', 'M10 10', 'M0 0L5', 'M0 0L5 5 url(x)', 'M0 0<script>', 'M0 0LNaN 5', 'M0 0L1e999 5', 'M0 0Z5', `M0 0${'L1 1'.repeat(700)}`]) {
      expect(problems(path(d)), d).not.toEqual([]);
    }
  });
});

describe('drawings', () => {
  it('fit tightly around their shapes, outlines included', () => {
    expect(made(drawn({ numbers: [500, 300, 100], stroke: 'body', strokeWidth: 20 })).view).toEqual({ x: 390, y: 190, width: 220, height: 220 });
    expect(car.view.y + car.view.height).toBe(395 + 78 + 6);
  });

  it('refuse anything too big, too detailed or unclear', () => {
    expect(problems(drawn({ numbers: [1e6, 0, 5] }))).not.toEqual([]);
    expect(problems(drawn({ numbers: [0, 0, -5] }))).not.toEqual([]);
    expect(problems(drawn({ numbers: [0, 0] }))).toEqual(['shapes.0: numbers does not fit a circle: it has 2']);
    expect(problems(drawn({}, {}))).toEqual(['shapes.1.id: "a" is used twice']);
    expect(problems(drawn({ fill: 'glass' }))).toEqual(['shapes.0.fill: "glass" is not one of the colours']);
    expect(problems(drawn({ fill: 'url(https://example.com/x)' }))).not.toEqual([]);
    expect(problems(drawn({ fill: 'constructor' }))).not.toEqual([]);
    expect(problems(drawn({ fill: null }))).toEqual(['shapes.0.fill: has neither a fill nor an outline']);
    expect(problems(drawn({ type: 'polygon', numbers: [0, 0, 100, 0, 200, 0] }))).not.toEqual([]);
    expect(problems(newDrawing({ colors: [], shapes: [] }))).not.toEqual([]);
    expect(problems(drawn(...Array.from({ length: 151 }, (_, i) => ({ id: `s${i}` }))))).not.toEqual([]);
    const long = `M0 0${Array.from({ length: 500 }, (_, i) => `L${i} ${(i % 7) * 9}`).join('')}`;
    expect(problems(drawn(...Array.from({ length: 40 }, (_, i) => ({ id: `s${i}`, type: 'path' as const, d: long, numbers: null }))))).toEqual(['shapes: The drawing is too detailed']);
  });

  it('take common ways of writing the same thing', () => {
    const d = made(newDrawing({ colors: [{ name: ' body ', hex: '#F00' }], shapes: [shape({ stroke: 'none' })] }));
    expect(d.colors).toEqual({ body: '#ff0000' });
    expect(d.shapes[0]).toMatchObject({ stroke: null, strokeWidth: 0 });
  });

  it('keep nothing besides what the format names', () => {
    const extra = { ...car, onload: 'x()', shapes: car.shapes.map((s) => ({ ...s, href: 'https://example.com' })) };
    expect(JSON.stringify(drawingSchema.parse(extra))).toBe(JSON.stringify(car));
  });

  it('go to AI and back unchanged', () => expect(made(newDrawing(plainDrawing(car)))).toEqual(car));
});

describe('changing a drawing', () => {
  it('leaves every shape that is not mentioned exactly as it was', () => {
    const roof = { ...shape({ id: 'rack', type: 'rect', numbers: [400, 40, 200, 30, 5] }), above: 'body' };
    const after = made(changedDrawing(car, change({ colors: [{ name: 'body', hex: '#0000ff' }], set: [roof], remove: ['headlight'] })));
    expect(after.shapes.map((s) => s.id)).toEqual(['body', 'rack', 'window-back', 'window-front', 'door-handle', 'wheel-back', 'hub-back', 'wheel-front', 'hub-front']);
    const same = (d: Drawing) => JSON.stringify(d.shapes.filter((s) => !['rack', 'headlight'].includes(s.id)));
    expect(same(after)).toBe(same(car));
    expect(after.colors).toMatchObject({ body: '#0000ff', glass: car.colors.glass });
    expect(after.colors).not.toHaveProperty('light');
    expect(compareDrawings(car, after)).toEqual({ added: 1, changed: 0, removed: 1, recolored: 1, same: 8 });
  });

  it('changes a shape in place, or moves it when asked', () => {
    const wheel = { ...shape({ id: 'wheel-back', numbers: [255, 395, 90] }), above: null };
    const ids = (r: RedrawingReply) => made(changedDrawing(car, r)).shapes.map((s) => s.id);
    expect(ids(change({ set: [wheel] }))).toEqual(car.shapes.map((s) => s.id));
    expect(ids(change({ set: [{ ...wheel, above: 'body' }] })).slice(0, 2)).toEqual(['body', 'wheel-back']);
    expect(ids(change({ set: [{ ...wheel, id: 'smoke' }] }))[0]).toBe('smoke');
  });

  it('says what does not fit, in the words of the reply', () => {
    expect(problems(changedDrawing(car, change({ remove: ['wing'] })))).toEqual(['remove: There is no shape "wing"']);
    expect(problems(changedDrawing(car, change({ set: [{ ...shape({ id: 'x' }), above: 'wing' }] })))).toEqual(['set.0.above: There is no shape "wing"']);
    expect(problems(changedDrawing(car, change({ set: [{ ...shape({ id: 'x', fill: 'gold' }), above: 'body' }] })))).toEqual(['set.0.fill: "gold" is not one of the colours']);
    expect(problems(changedDrawing(car, change({ remove: car.shapes.map((s) => s.id) })))).not.toEqual([]);
    expect(problems(changedDrawing(car, change({})))).toEqual([': Nothing in the drawing changed']);
  });

  it('is checked the same way before the answer is accepted', () => {
    const material = { name: 'Car', about: '', style: '' };
    expect(askDrawing(material).schema.safeParse(CAR).success).toBe(true);
    expect(askDrawing(material).schema.safeParse({ ...CAR, colors: [] }).success).toBe(false);
    const ask = askRedrawing({ ...material, change: 'Blue', drawing: car });
    expect(ask.schema.safeParse(change({ remove: ['wing'] })).success).toBe(false);
    const reply = demoStory('redrawing', JSON.parse(ask.prompt.split('INPUT\n')[1])) as RedrawingReply;
    expect(ask.schema.safeParse(reply).success).toBe(true);
    const after = made(changedDrawing(car, reply));
    expect(compareDrawings(car, after)).toMatchObject({ added: 1, recolored: 1, changed: 0, same: car.shapes.length });
    expect(made(changedDrawing(after, demoStory('redrawing', { drawing: plainDrawing(after) }) as RedrawingReply))).not.toEqual(after);
  });
});

describe('a thing with a drawing', () => {
  const base = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
  const picture = { id: 'pic', kind: 'image' as const, file: 'pic.png', name: 'Pic', width: 300, height: 100 };
  const withCar = describeElement(addElement(base, base.scenes[0].id, 'thing', 'car'), 'car', { name: 'Car' });
  const thing = (p: Project) => { const e = findElement(p, 'car'); if (e?.kind !== 'thing') throw new Error('no car'); return e; };
  const pose = (p: Project) => evaluate(p, 0.5).elements.find((e): e is ThingPose => e.kind === 'thing' && e.elementId === 'car')!;

  it('shows its picture first, then its drawing, then a stand-in', () => {
    const drawnCar = keepDrawing(withCar, 'car', car, false);
    expect(projectSchema.safeParse(drawnCar).error).toBeUndefined();
    expect(pose(withCar).width / pose(withCar).height).toBeCloseTo(thing(withCar).ratio);
    expect(pose(drawnCar).width / pose(drawnCar).height).toBeCloseTo(ratioOf(car));
    const both = updateElement(addAsset(drawnCar, picture), 'car', 'thing', (e) => ({ ...e, assetId: 'pic' }));
    expect(pose(both)).toMatchObject({ assetId: 'pic' });
    expect(pose(both).width / pose(both).height).toBeCloseTo(3);
    expect(thingsToMake(withCar).map((e) => e.id)).toContain('car');
    expect(thingsToMake(drawnCar).map((e) => e.id)).not.toContain('car');
  });

  it('sets the picture aside when a drawing is kept, and undo brings it back', () => {
    const open = new OpenProject(updateElement(addAsset(withCar, picture), 'car', 'thing', (e) => ({ ...e, assetId: 'pic' })), false);
    open.update((p) => keepDrawing(p, 'car', car, false));
    expect(thing(open.getState().project)).toMatchObject({ drawing: car });
    expect(thing(open.getState().project).assetId).toBeUndefined();
    expect(open.getState().project.assets).toContainEqual(picture);
    open.undo();
    expect(thing(open.getState().project).assetId).toBe('pic');
    expect(thing(open.getState().project).drawing).toBeUndefined();
  });

  it('grows with what is added instead of shrinking to fit', () => {
    const before = keepDrawing(withCar, 'car', car, false);
    const taller = made(changedDrawing(car, change({ set: [{ ...shape({ id: 'mast', type: 'rect', numbers: [500, -326, 20, 405, 0] }), above: null }] })));
    const after = keepDrawing(before, 'car', taller, true);
    expect(taller.view.height / car.view.height).toBeCloseTo(2, 1);
    expect(thing(after).height / thing(before).height).toBeCloseTo(taller.view.height / car.view.height, 3);
  });

  it('is put forward without changing the cartoon, and paid for either way', async () => {
    const answer = (value: unknown) => vi.stubGlobal('fetch', async () => Response.json({ value, usd: 0.01 }));
    const { drawThing, changeDrawing } = await import('../src/ai/work');
    const { proposalsOf } = await import('../src/ai/proposals');
    const open = new OpenProject(withCar, false);
    answer(CAR);
    await drawThing(open, 'car');
    expect(thing(open.getState().project)).toEqual(thing(withCar));
    expect(proposalsOf(open).get('car')).toMatchObject({ drawing: car, from: null });
    expect(open.getState().project.spending.at(-1)).toMatchObject({ job: 'drawer', usd: 0.01 });
    expect(open.getState().canUndo).toBe(false);

    open.update((p) => keepDrawing(p, 'car', car, false));
    answer(change({ remove: ['headlight'] }));
    await changeDrawing(open, 'car', 'No lights');
    expect(proposalsOf(open).get('car')).toMatchObject({ from: car, wish: 'No lights' });
    expect(thing(open.getState().project).drawing).toEqual(car);
    open.undo();
    expect(thing(open.getState().project).drawing).toBeUndefined();
    expect(open.getState().project.spending).toHaveLength(withCar.spending.length + 2);
    vi.unstubAllGlobals();
  });
});
