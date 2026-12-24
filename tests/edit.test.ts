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
