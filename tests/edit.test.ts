import { describe, expect, it, vi } from 'vitest';
import * as edit from '../src/document/edit';
import { layoutScene } from '../src/document/layout';
import { projectSchema, type Project } from '../src/document/schema';
import { starterProject } from '../src/document/templates';
import { OpenProject } from '../src/projectStore';

const base = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
const s0 = base.scenes[0].id;
const s1 = base.scenes[1].id;
const [max, mia] = base.elements.map((c) => c.id);
const placed = (p: Project, clipId: string, sceneId = s0) =>
  layoutScene(edit.findScene(p, sceneId)!, p.activeLanguage).clips.find((c) => c.clip.id === clipId)!;
const valid = (p: Project) => expect(projectSchema.safeParse(p).error).toBeUndefined();

describe('clips', () => {
  it('moves a clip to the asked time and keeps its tie to a line', () => {
    const p = edit.moveClip(base, s0, 'mia-no', 7);
    expect(placed(p, 'mia-no').start).toBeCloseTo(7);
    expect(placed(p, 'mia-no').clip.start.line).toBe('guess');
    expect(placed(edit.moveClip(base, s0, 'walk-in', -3), 'walk-in').start).toBe(0);
  });

  it('carries tied clips along when their line moves', () => {
    const before = placed(base, 'mia-no').start;
    const p = edit.moveClip(base, s0, 'hello', placed(base, 'hello').start + 1);
    expect(placed(p, 'mia-no').start).toBeCloseTo(before + 1);
  });

  it('trims either end without moving the other', () => {
    const { start, end } = placed(base, 'mia-no');
    const left = placed(edit.trimClip(base, s0, 'mia-no', 'start', start + 0.3), 'mia-no');
    expect([left.start, left.end]).toEqual([expect.closeTo(start + 0.3, 2), expect.closeTo(end, 2)]);
    const right = placed(edit.trimClip(base, s0, 'mia-no', 'end', end + 1), 'mia-no');
    expect([right.start, right.end]).toEqual([expect.closeTo(start, 2), expect.closeTo(end + 1, 2)]);
    expect(placed(edit.trimClip(base, s0, 'mia-no', 'end', 0), 'mia-no').duration).toBeCloseTo(edit.MIN_CLIP);
    expect(edit.trimClip(base, s0, 'hello', 'end', 9)).toBe(base);
  });

  it('ties and unties without moving anything', () => {
    const { start } = placed(base, 'mia-no');
    for (const [line, edge] of [[null, 'start'], ['hello', 'end'], ['guess', 'end']] as const) {
      expect(placed(edit.anchorClip(base, s0, 'mia-no', line, edge), 'mia-no').start).toBeCloseTo(start, 2);
    }
  });

  it('refuses to make two lines wait for each other', () => {
    expect(edit.canFollow(base.scenes[0], 'hello', 'guess')).toBe(false);
    expect(edit.canFollow(base.scenes[0], 'hello', 'hello')).toBe(false);
    expect(edit.anchorClip(base, s0, 'hello', 'guess')).toBe(base);
  });

  it('leaves tied clips in place when their line is deleted', () => {
    const p = edit.removeClip(base, s0, 'hello');
    for (const id of ['max-wave', 'guess', 'mia-no']) {
      expect(placed(p, id).start).toBeCloseTo(placed(base, id).start, 2);
    }
    valid(p);
  });

  it('finds free time on the same track only', () => {
    const line = placed(base, 'hello');
    const middle = line.start + 0.5;
    expect(edit.freeTime(base, s0, { type: 'dialogue', elementId: max }, middle)).toBeCloseTo(line.end, 2);
    expect(edit.freeTime(base, s0, { type: 'dialogue', elementId: mia }, middle)).toBeCloseTo(middle, 2);
    expect(edit.freeTime(base, s0, { type: 'dialogue', elementId: max }, 0)).toBe(0);
  });

  it('puts a copy straight after the original', () => {
    const p = edit.duplicateClip(base, s0, 'mia-no', 'copy');
    expect(placed(p, 'copy').start).toBeCloseTo(placed(p, 'mia-no').end, 2);
  });

  it('keeps a recording when its line is rewritten, and notices', () => {
    const line = edit.findClip(base, s0, 'hello');
    if (line?.type !== 'dialogue') throw new Error('expected a line');
    const { text } = line.versions.en;
    const voiced = edit.patchClip(base, s0, 'hello', 'dialogue', {
      versions: { en: { text, take: { assetId: 'a', text, duration: 1, mouth: [] } } },
    });
    const stale = (p: Project) => {
      const clip = edit.findClip(p, s0, 'hello');
      return clip?.type === 'dialogue' && edit.isTakeStale(clip, 'en');
    };
    const changed = edit.setLineText(voiced, s0, 'hello', 'New words');
    expect([stale(voiced), stale(changed), stale(edit.setLineText(changed, s0, 'hello', text))]).toEqual([false, true, false]);
  });
});

describe('scenes and characters', () => {
  it('adds, copies, reorders and removes scenes, always keeping one', () => {
    let p = edit.addScene(base, s0, 'new');
    expect(p.scenes.map((s) => s.id)).toEqual([s0, 'new', s1]);
    p = edit.moveScene(edit.duplicateScene(p, 'new', 'copy'), 'copy', 0);
    expect(p.scenes.map((s) => s.id)).toEqual(['copy', s0, 'new', s1]);
    valid(p);
    for (const { id } of p.scenes) p = edit.removeScene(p, id);
    expect(p.scenes).toHaveLength(1);
  });

  it('removes a character everywhere, including from the camera', () => {
    const p = edit.removeElement(base, mia);
    expect(JSON.stringify(p)).not.toContain(mia);
    expect(placed(p, 'shot-3').start).toBeCloseTo(placed(base, 'shot-3').start, 2);
    valid(p);
  });

  it('finds newcomers their own place to stand', () => {
    let p = base;
    for (let i = 0; i < 3; i += 1) p = edit.addElement(p, s0, 'character');
    const xs = p.scenes[0].placed.map((c) => c.x);
    expect(new Set(xs).size).toBe(xs.length);
    valid(p);
  });

  it('moves the start before a walk and the destination after it', () => {
    const p = edit.addClip(base, s1, {
      id: 'later', type: 'action', elementId: max, action: 'walkTo', toX: 900, start: { at: 2 }, duration: 1,
    });
    expect(edit.setPosition(p, s1, max, 1, { x: 700 }).scenes[1].placed[0].x).toBe(700);
    const after = edit.setPosition(p, s1, max, 5, { x: 700 });
    expect(after.scenes[1].placed[0].x).toBe(p.scenes[1].placed[0].x);
    expect(edit.findClip(after, s1, 'later')).toMatchObject({ toX: 700 });
  });
});

describe('undo', () => {
  const rename = (name: string) => (p: Project) => ({ ...p, name });
  it('goes back and forward through edits, and a new edit drops the redo', () => {
    const open = new OpenProject(base, false);
    open.update(rename('a'));
    open.update(rename('b'));
    open.undo();
    expect(open.getState()).toMatchObject({ project: { name: 'a' }, canUndo: true, canRedo: true });
    open.redo();
    expect(open.getState().project.name).toBe('b');
    open.undo();
    open.update(rename('c'));
    open.redo();
    expect(open.getState().project.name).toBe('c');
    open.undo();
    open.undo();
    open.undo();
    expect(open.getState().project).toBe(base);
    expect(open.getState().canUndo).toBe(false);
  });

  it('treats a run of merged edits as one step, but not after a pause', () => {
    vi.useFakeTimers();
    const open = new OpenProject(base, false);
    for (const n of ['a', 'ab', 'abc']) open.update(rename(n), 'name');
    vi.advanceTimersByTime(5000);
    open.update(rename('abcd'), 'name');
    open.undo();
    expect(open.getState().project.name).toBe('abc');
    open.undo();
    expect(open.getState().project).toBe(base);
    vi.useRealTimers();
  });
});

describe('silent lines', () => {
  it('counts lines without a voice in the active language', () => {
    const p = starterProject({ name: 'x', shape: 'vertical', resolution: 1080 });
    const { lines, silent } = edit.countLines(p);
    expect(lines).toBeGreaterThan(1);
    expect(silent).toBe(lines);
    const take = { assetId: 'a', text: 'x', duration: 1, mouth: [] };
    const voiced = structuredClone(p);
    const line = voiced.scenes[0].clips.find((c) => c.type === 'dialogue')!;
    if (line.type === 'dialogue') line.versions[p.activeLanguage].take = take;
    expect(edit.countLines(voiced)).toEqual({ lines, silent: lines - 1 });
    expect(edit.countLines({ ...p, activeLanguage: 'fr' })).toEqual({ lines: 0, silent: 0 });
  });
});

describe('elements in a scene', () => {
  const withCar = edit.addElement(base, s0, 'thing', 'car');
  const entry = (p: Project, id = 'car') => p.scenes[0].placed.find((c) => c.elementId === id);

  it('puts a new thing where it covers least', () => {
    const second = edit.addElement(withCar, s0, 'thing', 'cart');
    expect(entry(second, 'cart')!.x).not.toBe(entry(second)!.x);
    const alone = { ...base, scenes: [{ ...base.scenes[0], placed: [], clips: [] }, ...base.scenes.slice(1)] };
    expect(entry(edit.addElement(alone, s0, 'thing', 'car'))!.x).toBe(960);
  });

  it('duplicates a thing beside itself, with its size and the times it is shown', () => {
    let p = edit.addClip(withCar, s0, { id: 'seen', type: 'show', elementId: 'car', start: { at: 1 }, duration: 2, enter: 'pop', exit: 'fade' });
    p = edit.setScale(p, s0, 'car', 0, 1.4);
    p = edit.duplicateThing(p, s0, 'car', 0, 'twin');
    valid(p);
    expect(edit.findClip(p, s0, 'seen')).toMatchObject({ elementId: 'car' });
    expect(entry(p, 'twin')).toMatchObject({ scale: 1.4, facing: entry(p)!.facing });
    expect(entry(p, 'twin')!.x).not.toBe(entry(p)!.x);
    expect(p.scenes[0].clips.filter((c) => c.type === 'show').map((c) => c.type === 'show' && c.elementId)).toEqual(['car', 'twin']);
    expect(p.elements.map((e) => e.id).indexOf('twin')).toBe(p.elements.map((e) => e.id).indexOf('car') + 1);
    expect(edit.duplicateThing(p, s0, max, 0)).toBe(p);
  });

  it('resizes the start before a move and the destination after it', () => {
    const p = edit.addClip(withCar, s0, { id: 'grow', type: 'move', elementId: 'car', start: { at: 2 }, duration: 1, toScale: 2 });
    expect([edit.scaleAt(p, s0, 'car', 1), edit.scaleAt(p, s0, 'car', 4)]).toEqual([1, 2]);
    expect(entry(edit.setScale(p, s0, 'car', 1, 0.5))).toMatchObject({ scale: 0.5 });
    const later = edit.setScale(p, s0, 'car', 4, 3);
    expect(entry(later)!.scale).toBeUndefined();
    expect(edit.findClip(later, s0, 'grow')).toMatchObject({ toScale: 3 });
    expect(entry(edit.setScale(p, s0, 'car', 1, 900))).toMatchObject({ scale: 20 });
    valid(later);
  });

  it('turns someone round from the start, or after they have walked', () => {
    const start = base.scenes[1].placed.find((c) => c.elementId === max)!.facing;
    const turned = edit.turnTo(base, s1, max, 0, start === 'left' ? 'right' : 'left');
    expect(turned.scenes[1].placed.find((c) => c.elementId === max)!.facing).not.toBe(start);
    const walk = placed(base, 'walk-in');
    const after = edit.turnTo(base, s0, max, walk.start + 0.1, 'left', 'round');
    expect(placed(after, 'round').start).toBeCloseTo(walk.end, 2);
    expect(edit.findClip(after, s0, 'round')).toMatchObject({ action: 'turn', facing: 'left' });
    // Doing it again turns them back instead of adding another turn.
    const back = edit.turnTo(after, s0, max, walk.end + 0.1, 'right');
    expect(back.scenes[0].clips).toHaveLength(after.scenes[0].clips.length);
    expect(edit.findClip(back, s0, 'round')).toMatchObject({ facing: 'right' });
    valid(back);
  });

  it('moves the starting spot at the very start of a walk, and where it ends after that', () => {
    const walk = placed(base, 'walk-in');
    const atStart = edit.setPosition(base, s0, max, walk.start, { x: 700 });
    expect(entry(atStart, max)!.x).toBe(700);
    expect(edit.findClip(atStart, s0, 'walk-in')).toEqual(edit.findClip(base, s0, 'walk-in'));
    const during = edit.setPosition(base, s0, max, walk.start + 0.2, { x: 700 });
    expect(entry(during, max)!.x).toBe(entry(base, max)!.x);
    expect(edit.findClip(during, s0, 'walk-in')).toMatchObject({ toX: 700 });
  });

  it('takes an element out of one scene, and brings it back with undo', () => {
    const open = new OpenProject(withCar, false);
    open.update((p) => edit.removeFromScene(p, s0, 'car'));
    expect(entry(open.getState().project)).toBeUndefined();
    expect(open.getState().project.elements.some((e) => e.id === 'car')).toBe(true);
    open.undo();
    expect(open.getState().project).toBe(withCar);
  });

  it('knows which scenes an element is in, also as part of a background', () => {
    const place = base.scenes[0].placeId;
    const p = edit.addNewPiece(base, place, { name: 'Rock' });
    const rock = p.elements.at(-1)!.id;
    expect(edit.scenesWith(p, rock).map((s) => s.id)).toEqual(p.scenes.filter((s) => s.placeId === place).map((s) => s.id));
    expect(edit.scenesWith(withCar, 'car').map((s) => s.id)).toEqual([s0]);
  });
});
