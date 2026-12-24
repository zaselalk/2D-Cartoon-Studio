import { describe, expect, it } from 'vitest';
import {
  addClip, addPiece, copyPiece, duplicateScene, pieceAt, positionAt, removeElement, removePiece, setPieceAt, setPlace, setPosition, updateScene,
} from '../src/document/edit';
import { readyFindings } from '../src/document/ready';
import { type Clip, type Placed, type Project, projectSchema, SHAPE_KEYS } from '../src/document/schema';
import { applyScene, bareLines, describeScene, isPieceOnly } from '../src/document/storyboard';
import { makePlace, starterProject } from '../src/document/templates';
import { rowsOf } from '../src/editor/rows';
import type { CharacterPose } from '../src/elements/character';
import type { ThingPose } from '../src/elements/thing';
import { depthSize, GROUND, groundRise } from '../src/elements/world';
import { evaluate, seenAt } from '../src/evaluate';
import { formatOf } from '../src/project';

const base = starterProject({ name: 'Moving', shape: 'vertical', resolution: 1080 });
const s0 = base.scenes[0].id;
const [first, second] = base.scenes[1].placed;
const who = first.elementId;
const placeId = base.scenes[0].placeId;

const stage = (placed: Partial<Placed>[], clips: Clip[] = [], shape: Project['shape'] = 'vertical'): Project => ({
  ...base, shape, scenes: [{ ...base.scenes[0], transition: 'cut', duration: 8, clips, placed: placed.map((c, i) => ({ elementId: [first, second][i].elementId, x: 960, facing: 'right', ...c })) }],
});
const walk = (to: { toX?: number; toY?: number; toDepth?: number }, at = 1, duration = 3): Clip => ({ id: 'walk', type: 'action', elementId: who, action: 'walkTo', ...to, start: { at }, duration });
const shot = (shot: 'wide' | 'full' | 'medium' | 'close', target?: string): Clip => ({ id: 'cam', type: 'camera', shot, target, start: { at: 0 }, duration: 8, ease: 0 });
const pose = (p: Project, t: number) => evaluate(p, t).characters.find((c) => c.id === who)!;
const times = (from: number, to: number, step = 1 / 30) => Array.from({ length: Math.round((to - from) / step) + 1 }, (_, i) => from + i * step);

/** Where the ankles are in the world, worked out from the angles as the puppet turns them. */
function ankles(p: CharacterPose): { x: number; up: number }[] {
  return [p.nearLeg, p.farLeg].map(({ thigh, shin }) => {
    const [a, b] = [thigh, thigh + shin];
    const x = -Math.sin(a) * 95 - Math.sin(b) * 95;
    const down = Math.cos(a) * 95 + Math.cos(b) * 95;
    return { x: p.x + x * p.scale * p.facing, up: (p.base ?? 0) + (180 - p.bob - down - 14) * p.scale };
  });
}

describe('nearer and farther', () => {
  it('leaves everyone at the usual line exactly as they were', () => {
    expect(pose(stage([{}]), 1)).toEqual(pose(stage([{ depth: 0, y: 0 }]), 1));
    expect(pose(stage([{}]), 1)).not.toHaveProperty('depth');
    expect(pose(stage([{}]), 1)).not.toHaveProperty('base');
  });

  it('makes people smaller and higher the farther away they are, and covers them with whoever is nearer', () => {
    const p = stage([{ depth: 0.6 }, { depth: -0.3 }]);
    expect(projectSchema.parse(p)).toEqual(p);
    const { elements } = evaluate(p, 1);
    const [far, near] = elements.filter((e) => e.kind === 'character');
    expect(far.id).toBe(who);
    expect(far).toMatchObject({ layer: 'far', base: groundRise(0.6) });
    expect(far.scale / near.scale).toBeCloseTo(depthSize(0.6) / depthSize(-0.3), 1);
    expect(near.layer).toBe('near');
  });

  it('stands among the pieces of the place, in front of what is farther and behind what is nearer', () => {
    let p = stage([{ depth: 0.4 }]);
    p = { ...p, elements: [...p.elements, { id: 'tree', kind: 'thing', name: 'Tree', height: 2, ratio: 1 }] };
    p = addPiece(addPiece(p, placeId, 'tree', 'close'), placeId, 'tree', 'away');
    p = { ...p, elements: p.elements.map((e) => (e.kind === 'place' && e.id === placeId ? { ...e, pieces: e.pieces.map((x) => ({ ...x, depth: x.id === 'away' ? 0.8 : 0.2 })) } : e)) };
    expect(evaluate(p, 1).elements.map((e) => e.id)).toEqual(['away', who, 'close']);
  });

  it.each(SHAPE_KEYS)('keeps whoever a %s shot looks at in the picture, however far away', (shape) => {
    for (const depth of [-0.4, 0.3, 0.8]) {
      for (const kind of ['full', 'medium', 'close'] as const) {
        const { camera, characters: [c] } = evaluate(stage([{ depth, x: 1050 }], [shot(kind, who)], shape), 1);
        expect(seenAt(c, camera.x), `${kind} at ${depth}`).toBeCloseTo(camera.x, 3);
      }
    }
  });

  it('films someone far away as large as anyone else from close by', () => {
    const size = (depth: number) => { const { camera, characters: [c] } = evaluate(stage([{ depth }], [shot('close', who)]), 1); return c.scale * camera.zoom; };
    expect(size(0.6)).toBeCloseTo(size(0), 5);
  });

  it('walks there, and comes towards us from the front', () => {
    const away = stage([{}], [walk({ toX: 1100, toDepth: 0.8 })]);
    const sizes = times(1, 4).map((t) => pose(away, t).scale);
    sizes.slice(1).forEach((size, i) => expect(size).toBeLessThanOrEqual(sizes[i]));
    expect(pose(away, 5)).toMatchObject({ x: 1100, depth: 0.8 });
    expect(pose(away, 2.5)).not.toHaveProperty('front');
    const nearer = stage([{ depth: 0.8 }], [walk({ toDepth: 0 })]);
    expect(pose(nearer, 0.5)).not.toHaveProperty('front');
    expect(pose(nearer, 2.5).front?.steps).toHaveLength(2);
    expect(pose(nearer, 6).front).toEqual({ nod: 0, shake: 0 });
    expect(pose(nearer, 6)).not.toHaveProperty('depth');
  });
});

describe('up and down', () => {
  it('uses the height as the ground', () => {
    const p = stage([{ y: 300 }], [{ id: 'j', type: 'action', elementId: who, action: 'jump', start: { at: 1 }, duration: 1 }]);
    expect(pose(p, 0.5)).toMatchObject({ base: 300, air: 0, layer: 'cast' });
    expect(pose(p, 1.5).air).toBeGreaterThan(50);
  });

  it.each(SHAPE_KEYS)('keeps the head of someone high up in a %s picture', (shape) => {
    for (const y of [200, 500]) {
      for (const clips of [[], [shot('full', who)], [shot('medium', who)], [shot('close', who)]]) {
        const { camera, characters: [c] } = evaluate(stage([{ y }], clips, shape), 1);
        const top = camera.y - formatOf({ shape, resolution: 1080 }).viewHeight / camera.zoom / 2;
        expect(GROUND - (c.base ?? 0) - 430 * c.scale).toBeGreaterThan(top);
      }
    }
  });

  it.each([[400, 0], [400, 300], [-400, -200], [250, 250]])('puts the feet down on the way over %d and %d up, and keeps them there', (across, up) => {
    const from = { x: 960 - across / 2, y: up < 0 ? -up : 0 };
    const p = stage([from], [walk({ toX: from.x + across, toY: from.y + up })]);
    const path = (x: number) => from.y + up * Math.min(1, Math.max(0, (x - from.x) / across));
    let held = 0;
    const seen = times(1.6, 3.2).map((t) => ankles(pose(p, t)));
    for (const foot of [0, 1]) {
      for (let i = 1; i < seen.length; i += 1) {
        const [a, b] = [seen[i - 1][foot], seen[i][foot]];
        // Never into the ground.
        expect(b.up).toBeGreaterThan(path(b.x) - 14);
        if (Math.abs(a.x - b.x) < 0.5 && Math.abs(a.up - b.up) < 0.5) {
          held += 1;
          expect(Math.abs(b.up - path(b.x))).toBeLessThan(14);
        }
      }
    }
    // At any moment one foot or the other stands still.
    expect(held).toBeGreaterThan(seen.length * 0.8);
    expect(pose(p, 6).x).toBe(from.x + across);
    expect(pose(p, 6).base ?? 0).toBe(from.y + up);
  });

  it('keeps every number finite for walks in any direction', () => {
    const finite = (v: unknown): boolean => (typeof v === 'number' ? Number.isFinite(v) : !v || typeof v !== 'object' || Object.values(v).every(finite));
    for (const to of [{}, { toX: 960 }, { toY: 300 }, { toDepth: 0.8 }, { toX: 961, toY: 900 }, { toX: 700, toY: 200, toDepth: -0.4 }]) {
      const p = stage([{}], [walk(to)]);
      for (const t of times(0.9, 4.5, 0.1)) expect(finite(evaluate(p, t).characters), `${JSON.stringify(to)} at ${t}`).toBe(true);
    }
  });

  it('says when someone high up speaks out of the picture', () => {
    const line: Clip = { id: 'l', type: 'dialogue', elementId: who, versions: { en: { text: 'Can anybody see me up here at all?' } }, start: { at: 0.5 } };
    const away = stage([{ y: 1400 }, {}], [line]);
    const seen = stage([{ y: 200 }, {}], [line]);
    const says = (p: Project) => readyFindings(p).some((f) => /out of the picture/.test(f.text));
    expect(says(seen)).toBe(false);
    expect(says(away)).toBe(true);
  });
});

describe('dragging people', () => {
  it('changes where they start, or where a walk takes them', () => {
    const p = stage([{}], [walk({ toX: 1100 })]);
    const early = setPosition(p, s0, who, 0.5, { depth: 0.5, y: 100 });
    expect(early.scenes[0].placed[0]).toMatchObject({ depth: 0.5, y: 100 });
    const late = setPosition(p, s0, who, 4.5, { depth: 0.5, y: 100, x: 1000 });
    expect(late.scenes[0].placed[0]).toEqual(p.scenes[0].placed[0]);
    expect(late.scenes[0].clips[0]).toMatchObject({ toX: 1000, toY: 100, toDepth: 0.5 });
    expect(positionAt(late, s0, who, 4.5)).toEqual({ x: 1000, y: 100, depth: 0.5 });
    expect(positionAt(setPosition(p, s0, who, 0, { depth: 9 }), s0, who, 0)?.depth).toBe(0.8);
  });
});

describe('moving pieces of a background', () => {
  const withCloud = (): Project => {
    const p = { ...base, elements: [...base.elements, { id: 'cloud', kind: 'thing' as const, name: 'Cloud', height: 0.5, ratio: 2 }] };
    return addPiece(p, placeId, 'cloud', 'piece');
  };
  const move: Clip = { id: 'drift', type: 'move', elementId: placeId, pieceId: 'piece', toX: 1500, toY: 400, toScale: 2, start: { at: 0.5 }, duration: 1 };
  const moving = addClip(withCloud(), s0, move);
  const cloud = (p: Project, t: number) => evaluate(p, t).elements.find((e): e is ThingPose => e.id === 'piece')!;
  const piece = moving.elements.flatMap((e) => (e.kind === 'place' ? e.pieces : []))[0];

  it('glides in the scene that has the clip, and only there', () => {
    expect(projectSchema.parse(moving)).toEqual(moving);
    expect(cloud(moving, 0.2).x).toBe(piece.x);
    expect(cloud(moving, 1).x).toBeGreaterThan(piece.x);
    expect(cloud(moving, 1.6)).toMatchObject({ x: 1500, y: GROUND - 400 - groundRise(piece.depth), height: 500 });
    expect(cloud(moving, 1.6).layer).toBe('far');
  });

  it('is dragged to where the clip takes it, or else to where it stands', () => {
    const later = setPieceAt(moving, s0, 'piece', 2, { x: 1300, y: 200 });
    expect(later.scenes[0].clips.find((c) => c.id === 'drift')).toMatchObject({ toX: 1300, toY: 200, toScale: 2 });
    expect(later.elements).toEqual(moving.elements);
    const before = setPieceAt(moving, s0, 'piece', 0.2, { x: 700 });
    expect(before.scenes[0].clips).toEqual(moving.scenes[0].clips);
    expect(pieceAt(before, before.scenes[0], { ...piece, x: 700 }, 0.2).x).toBe(700);
  });

  it('has a row in the timeline while it moves or is worked on', () => {
    const rows = (p: Project, id?: string) => rowsOf(p, new Set(), id).filter((r) => r.pieceId !== undefined);
    expect(rows(withCloud())).toEqual([]);
    expect(rows(withCloud(), 'piece')).toMatchObject([{ name: 'Cloud', label: 'Moves', items: [] }]);
    expect(rows(moving)).toMatchObject([{ elementId: placeId, items: [{ placed: { clip: { id: 'drift' } } }] }]);
  });

  it('takes the clip along when the piece, its thing or the background goes', () => {
    const has = (p: Project) => p.scenes.some((s) => s.clips.some((c) => c.id === 'drift'));
    expect(has(duplicateScene(moving, s0))).toBe(true);
    expect(has(copyPiece(moving, placeId, 'piece'))).toBe(true);
    expect(has(removePiece(moving, placeId, 'piece'))).toBe(false);
    expect(has(removeElement(moving, 'cloud'))).toBe(false);
    const other = makePlace('room');
    expect(has(setPlace({ ...moving, elements: [...moving.elements, other] }, s0, other.id))).toBe(false);
  });

  it('is told to AI by its name, and comes back the same', () => {
    const scene = moving.scenes[0];
    expect(isPieceOnly(moving, scene, 'cloud')).toBe(true);
    const told = describeScene(moving, scene);
    expect(told.clips.find((c) => c.id === 'drift')).toMatchObject({ type: 'move', character: 'Cloud' });
    const back = applyScene(moving, s0, told);
    expect(back.scenes[0].clips.find((c) => c.id === 'drift')).toEqual(move);
    const added = applyScene(withCloud(), s0, { ...told, clips: told.clips.map((c) => (c.id === 'drift' ? { ...c, id: 'new' } : c)) });
    expect(added.scenes[0].clips.at(-1)).toMatchObject({ type: 'move', elementId: placeId, pieceId: 'piece', toX: 1500 });
    expect(added.scenes[0].placed).toEqual(base.scenes[0].placed);
  });

  it('is not enough to show what a line says', () => {
    const line: Clip = { id: 'talk', type: 'dialogue', elementId: who, versions: { en: { text: 'Nothing to see here.' } }, start: { at: 0 } };
    const p = updateScene(moving, s0, (s) => ({ ...s, clips: [line, { ...line, id: 'talk2', start: { at: 0, line: 'talk', edge: 'end' } }, move] }));
    expect(bareLines(p).some((c) => c.id === 'talk2')).toBe(true);
  });
});

it('gives AI people’s distance and height, and takes them back', () => {
  const p = stage([{ depth: 0.3, y: 120 }], [walk({ toX: 1100, toY: 0, toDepth: -0.2 })]);
  const told = describeScene(p, p.scenes[0]);
  expect(told.cast[0]).toMatchObject({ y: 120, depth: 0.3 });
  const back = applyScene(p, s0, told);
  expect(back.scenes[0].placed).toEqual(p.scenes[0].placed);
  expect(back.scenes[0].clips).toEqual(p.scenes[0].clips);
});
