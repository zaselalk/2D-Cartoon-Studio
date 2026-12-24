import { describe, expect, it } from 'vitest';
import {
  addClip, addElement, addPiece, addScene, arrangePiece, changePieceHere, copyPiece, positionAt, removeElement, removePiece, setPieceOwn, setPosition, sharePiece, trimClip, updateElement, updatePiece, updateScene,
} from '../src/document/edit';
import { selectIn } from '../src/editor/selection';
import { layoutProject } from '../src/document/layout';
import { isOutdated, migrate } from '../src/document/migrate';
import { type Clip, type Project, projectSchema, SHAPE_KEYS } from '../src/document/schema';
import { applyScene, describeScene } from '../src/document/storyboard';
import { addLanguage, applyTranslation, removeLanguage, wordsToTranslate } from '../src/document/takes';
import { starterProject } from '../src/document/templates';
import { elementsOf, findElement } from '../src/elements';
import type { ThingPose } from '../src/elements/thing';
import type { Pose } from '../src/elements/types';
import { evaluate } from '../src/evaluate';

const base = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
const [s0, s1] = base.scenes.map((s) => s.id);
const valid = (p: Project) => { expect(projectSchema.safeParse(p).error).toBeUndefined(); return p; };
const at = <K extends Pose['kind']>(p: Project, t: number, id: string, kind: K) =>
  evaluate(p, t).elements.find((e): e is Extract<Pose, { kind: K }> => e.id === id && e.kind === kind);
const clip = (p: Project, c: Partial<Clip> & { type: Clip['type'] }) => addClip(p, s0, { id: `${c.type}-${p.scenes[0].clips.length}`, start: { at: 1 }, duration: 2, ...c } as Clip);

/** The same cartoon as version 1 of the format had it. */
const old = () => ({
  version: 1, id: 'old', revision: 3, name: 'Old', shape: 'vertical', resolution: 1080, languages: ['en'], activeLanguage: 'en', brief: '', style: '',
  characters: [{ id: 'max', name: 'Max', look: (base.elements[0] as { look: unknown }).look }],
  scenes: [
    { id: 'a', title: 'Park', background: { kind: 'image', assetId: 'pic', ground: 0.7 }, place: 'A park', cast: [{ characterId: 'max', x: 900, facing: 'left' }], duration: null, transition: 'cut',
      clips: [{ id: 'l', type: 'dialogue', characterId: 'max', start: { at: 0 }, versions: { en: { text: 'Hi' } } }, { id: 'c', type: 'camera', target: 'max', shot: 'close', ease: 0, duration: 1, start: { at: 0 } }] },
    { id: 'b', title: 'Park again', background: { kind: 'image', assetId: 'pic', ground: 0.7 }, place: 'A park', cast: [], clips: [], duration: 3, transition: 'cut' },
    { id: 'place-1', title: 'Out', background: { kind: 'builtin', name: 'night' }, cast: [], clips: [], duration: 3, transition: 'fade' },
  ],
  assets: [{ id: 'pic', kind: 'image', file: 'x.png', name: 'x', width: 9, height: 16 }], music: null, spending: [],
  story: { step: 'done', tone: 'Funny', seconds: 30, script: {
    title: 'Old', characters: [{ id: 'max', name: 'Max', about: 'A builder', look: (base.elements[0] as { look: unknown }).look }],
    scenes: [{ id: 'a', title: 'Park', place: 'A park', lines: [{ id: 'l', characterId: 'max', text: 'Hi' }] }],
  } },
});

describe('upgrading older cartoons', () => {
  it('turns backgrounds into shared places and keeps everything else', () => {
    const before = old();
    const p = valid(migrate(before) as Project);
    expect(before).toEqual(old());
    expect(elementsOf(p, 'character')).toMatchObject([{ id: 'max', about: 'A builder' }]);
    expect(elementsOf(p, 'place')).toMatchObject([{ name: 'Park', about: 'A park', base: { assetId: 'pic', ground: 0.7 } }, { name: 'Street, night', base: { name: 'night' } }]);
    expect(p.scenes[0].placeId).toBe(p.scenes[1].placeId);
    expect(new Set([...p.elements, ...p.scenes].map((x) => x.id)).size).toBe(p.elements.length + p.scenes.length);
    expect(p.scenes[0]).toMatchObject({ placed: [{ elementId: 'max', x: 900 }], clips: [{ elementId: 'max' }, { target: 'max' }] });
    expect(p.story!.script!.scenes[0].lines[0].elementId).toBe('max');
    expect(evaluate(p, 0.5).characters).toHaveLength(1);
  });

  it('leaves current cartoons, and what is not a cartoon, alone', () => {
    expect(migrate(base)).toBe(base);
    expect([isOutdated(old()), isOutdated(base), isOutdated(null)]).toEqual([true, false, false]);
    for (const odd of [null, 3, 'x', [], { version: 1 }, { version: 1, scenes: [null, 4], characters: 'no' }]) expect(projectSchema.safeParse(migrate(odd)).success).toBe(false);
  });
});

describe('things, pictures and words', () => {
  it('stay in view for the whole scene unless told when', () => {
    let p = valid(addElement(base, s0, 'thing', 'car'));
    expect(at(p, 0, 'car', 'thing')).toMatchObject({ alpha: 1, layer: 'behind' });
    p = valid(clip(p, { type: 'show', elementId: 'car', enter: 'fade', exit: 'none' }));
    expect([0.5, 1.1, 2, 2.95, 3.1].map((t) => +at(p, t, 'car', 'thing')!.alpha.toFixed(1))).toEqual([0, 0.2, 1, 1, 0]);
    expect(elementsOf(p, 'thing')).toHaveLength(1);
  });

  it('move and grow, one move taking over from the last', () => {
    let p = addElement(base, s0, 'thing', 'car');
    p = setPosition(p, s0, 'car', 0, { x: 200, y: 40 });
    p = clip(p, { type: 'move', elementId: 'car', toX: 1200, toScale: 2 });
    p = valid(clip(p, { type: 'move', elementId: 'car', toX: 300, start: { at: 2 }, duration: 1 }));
    const x = (t: number) => at(p, t, 'car', 'thing')!.x;
    expect([x(0), x(3.5)]).toEqual([200, 300]);
    expect(Math.abs(x(1.999) - x(2.001))).toBeLessThan(2);
    expect(at(p, 3.5, 'car', 'thing')).toMatchObject({ y: 890 - 40 });
    // Dragging changes where the latest clip ends up, and height only where something sets it.
    const dragged = setPosition(p, s0, 'car', 3.5, { x: 700, y: 90 });
    expect(positionAt(dragged, s0, 'car', 3.5)).toEqual({ x: 700, y: 90 });
    expect(dragged.scenes[0].placed.at(-1)).toMatchObject({ x: 200, y: 90 });
    expect(trimClip(p, s0, 'move-11', 'end', 5).scenes[0].clips.at(-1)).toMatchObject({ duration: 3 });
  });

  it('can be looked at by the camera without leaving the background', () => {
    for (const shape of SHAPE_KEYS) {
      let p = addElement({ ...base, shape }, s0, 'thing', 'car');
      p = setPosition(updateElement(p, 'car', 'thing', (e) => ({ ...e, height: 3 })), s0, 'car', 0, { x: 960 });
      p = clip(p, { type: 'camera', shot: 'close', target: 'car', ease: 0 });
      const { camera } = evaluate(p, 1.5);
      expect(camera.x).toBeCloseTo(960, 0);
      expect(camera.zoom).toBeGreaterThan(0.9);
    }
  });

  it('does not count things when framing everyone', () => {
    const p = setPosition(addElement(base, s0, 'thing', 'car'), s0, 'car', 0, { x: 2500 });
    expect(evaluate(p, 0).camera).toEqual(evaluate(base, 0).camera);
  });

  it('zooms a picture for as long as it is shown', () => {
    let p = addElement(base, s0, 'picture', 'pic');
    p = clip(p, { type: 'show', elementId: 'pic', enter: 'none', exit: 'none' });
    expect(at(p, 0.5, 'pic', 'picture')).toBeUndefined();
    expect(at(p, 1, 'pic', 'picture')!.zoom).toBe(1);
    expect(at(p, 2.99, 'pic', 'picture')!.zoom).toBeGreaterThan(1.15);
  });

  it('shows words in each language, falls back to the original, and translates them', () => {
    let p = addLanguage(addElement(base, s0, 'text', 'date'), 'si');
    p = updateElement(p, 'date', 'text', (e) => ({ ...e, versions: { en: { text: '477 CE' } } }));
    const words = (language: string) => at({ ...p, activeLanguage: language }, 1, 'date', 'text')!.text;
    expect(words('si')).toBe('477 CE');
    expect(wordsToTranslate(p, 'si').map((e) => e.id)).toEqual(['date']);
    p = valid(applyTranslation(p, 'si', [{ id: 'date', source: '477 CE', text: 'ක්‍රි.ව. 477' }]));
    expect([words('en'), words('si')]).toEqual(['477 CE', 'ක්‍රි.ව. 477']);
    expect(wordsToTranslate(p, 'si')).toHaveLength(0);
    expect(findElement(removeLanguage(p, 'si'), 'date')).toMatchObject({ versions: { en: { text: '477 CE' } } });
  });

  it('are kept when AI rewrites the scene', () => {
    let p = addElement(addElement(base, s0, 'thing', 'car'), s0, 'narrator', 'voice');
    p = clip(p, { type: 'show', elementId: 'car', enter: 'pop', exit: 'fade', start: { at: 0, line: 'guess' } });
    p = clip(p, { type: 'camera', shot: 'close', target: 'car', ease: 0, start: { at: 9 } });
    const reply = describeScene(p, p.scenes[0]);
    reply.clips = reply.clips.filter((c) => c.id !== 'guess');
    reply.clips.push({ ...reply.clips[0], id: 'n', type: 'dialogue', character: 'Narrator', text: 'Long ago.', at: 0, anchor: null, edge: null, action: null, toX: null });
    const [scene] = valid(applyScene(p, s0, reply)).scenes;
    expect(scene.placed.map((c) => c.elementId)).toEqual([...base.scenes[0].placed.map((c) => c.elementId), 'car']);
    expect(scene.clips.find((c) => c.type === 'show')!.start).toEqual({ at: expect.closeTo(5.9, 0) });
    expect(scene.clips.some((c) => c.type === 'camera' && c.target === 'car')).toBe(true);
    expect(scene.clips.some((c) => c.type === 'dialogue' && c.elementId === 'voice')).toBe(true);
  });
});

describe('places built from things', () => {
  const built = () => {
    let p = addElement(addElement(base, s0, 'thing', 'rock'), s0, 'place', 'hill');
    p = addPiece(addPiece(p, 'hill', 'rock', 'far'), 'hill', 'rock', 'near');
    p = updatePiece(updatePiece(p, 'hill', 'far', { depth: 0.8 }), 'hill', 'near', { depth: -0.4 });
    return updateScene(updateScene(p, s0, (s) => ({ ...s, placeId: 'hill' })), s1, (s) => ({ ...s, placeId: 'hill' }));
  };
  const pieces = (p: Project, scene: number) =>
    evaluate(p, layoutProject(p).scenes[scene].start + 1).elements.filter((e): e is ThingPose => e.kind === 'thing' && e.piece);

  it('draws far pieces first and changes them in every scene', () => {
    const p = valid(arrangePiece(built(), 'hill', s0, 'far', { x: 500, y: 60 }));
    for (const scene of [0, 1]) expect(pieces(p, scene)).toMatchObject([{ id: 'far', layer: 'far', x: 500, y: 890 - 60 - 48 }, { id: 'near', layer: 'near', y: 890 + 52 }]);
  });

  it('can differ in one scene only', () => {
    let p = changePieceHere(changePieceHere(built(), s0, 'far', { x: 111 }), s0, 'near', { hidden: true });
    expect(pieces(valid(p), 0)).toMatchObject([{ id: 'far', x: 111 }]);
    expect(pieces(p, 1)).toHaveLength(2);
    expect(addScene(p, s0).scenes[1].pieces).toEqual(p.scenes[0].pieces);
    p = changePieceHere(changePieceHere(p, s0, 'far', null), s0, 'near', null);
    expect('pieces' in p.scenes[0]).toBe(false);
  });

  it('can be moved in every scene or only in one', () => {
    const at = (p: Project, scene: number) => { const { x, height } = pieces(p, scene).find((e) => e.id === 'far')!; return [x, height]; };
    const start = arrangePiece(built(), 'hill', s0, 'far', { x: 500 });
    const piece = (p: Project) => elementsOf(p, 'place').at(-1)!.pieces[0];
    let p = setPieceOwn(start, start.scenes[0], piece(start), true);
    expect(at(p, 0)).toEqual(at(start, 0));
    p = valid(arrangePiece(p, 'hill', s0, 'far', { x: 700, scale: 2 }));
    expect([at(p, 0)[0], at(p, 1)[0], at(p, 0)[1] / at(p, 1)[1]]).toEqual([700, 500, 2]);
    // Back to how the others have it, or the others like this one.
    expect(at(setPieceOwn(p, p.scenes[0], piece(p), false), 0)).toEqual(at(p, 1));
    const shared = valid(sharePiece(p, p.scenes[0], piece(p)));
    expect(at(shared, 1)).toEqual(at(p, 0));
    expect('pieces' in shared.scenes[0]).toBe(false);
  });

  it('can be there twice, and locked', () => {
    const p = valid(copyPiece(updatePiece(built(), 'hill', 'far', { locked: true }), 'hill', 'far', 'twin'));
    const [far, twin] = elementsOf(p, 'place').at(-1)!.pieces;
    expect([twin.id, twin.elementId, twin.locked]).toEqual(['twin', far.elementId, undefined]);
    expect(Math.abs(twin.x - far.x)).toBeGreaterThan(50);
    expect(copyPiece(p, 'hill', 'nothing')).toBe(p);
    // Beside where it is seen, also when this scene has it somewhere else.
    const moved = changePieceHere(built(), s0, 'far', { y: 200, scale: 2 });
    expect(elementsOf(valid(copyPiece(moved, 'hill', 'far', 'twin', moved.scenes[0])), 'place').at(-1)!.pieces[1]).toMatchObject({ id: 'twin', y: 200, scale: 2 });
  });

  it('is what a click on a background thing selects', () => {
    const p = built();
    expect(selectIn(p, { ...p.scenes[1], placed: [] }, 'rock')).toEqual({ kind: 'element', elementId: 'hill', pieceId: 'far' });
    expect(selectIn(p, p.scenes[0], 'rock')).toEqual({ kind: 'element', elementId: 'rock' });
  });

  it('forgets pieces that are gone, and keeps a place that is in use', () => {
    const p = changePieceHere(built(), s0, 'far', { hidden: true });
    expect(removePiece(p, 'hill', 'far').scenes[0].pieces).toBeUndefined();
    expect(elementsOf(valid(removeElement(p, 'rock')), 'place').at(-1)!.pieces).toEqual([]);
    expect(removeElement(p, 'hill')).toBe(p);
    const unused = base.scenes[0].placeId;
    expect(findElement(removeElement(p, unused), unused)).toBeUndefined();
  });
});
