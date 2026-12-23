import { describe, expect, it } from 'vitest';
import { estimateSpeech, FPS, layoutProject, layoutScene, sceneAt } from '../src/document/layout';
import { projectSchema, type Clip, type Project, type Scene } from '../src/document/schema';
import { starterProject, syncTestProject } from '../src/document/templates';

const options = { name: 'Test', shape: 'vertical', resolution: 1080 } as const;
const take = (duration: number) => ({ assetId: 'a', text: '', duration, mouth: [] });
const line = (id: string, start: Clip['start'], versions: Extract<Clip, { type: 'dialogue' }>['versions']): Clip =>
  ({ id, type: 'dialogue', characterId: 'c', start, versions });
const wave = (id: string, start: Clip['start']): Clip =>
  ({ id, type: 'action', characterId: 'c', action: 'wave', start, duration: 1 });
const scene = (clips: Clip[], duration: number | null = null): Scene =>
  ({ id: 's', title: '', background: { kind: 'builtin', name: 'street' }, cast: [], clips, duration, transition: 'cut' });
const startsOf = (s: Scene, language = 'en') =>
  Object.fromEntries(layoutScene(s, language).clips.map((c) => [c.clip.id, c.start]));

describe('templates', () => {
  it.each([starterProject(options), syncTestProject('square', 720)])('match the schema', (project) => {
    expect(projectSchema.parse(JSON.parse(JSON.stringify(project)))).toEqual(project);
  });
  it('makes a usable id from any name', () => {
    for (const name of ['Héllo Wörld!', 'ආයුබෝවන්', '日本語', '---', 'x'.repeat(80)]) {
      expect(projectSchema.safeParse(starterProject({ ...options, name })).success).toBe(true);
    }
  });
});

describe('clip timing', () => {
  const s = scene([
    wave('after', { at: 0.5, line: 'l2', edge: 'end' }),
    line('l2', { at: 0.25, line: 'l1', edge: 'end' }, { en: { text: '', take: take(2) }, fr: { text: '', take: take(3) } }),
    line('l1', { at: 1 }, { en: { text: '', take: take(1.5) }, fr: { text: '', take: take(4) } }),
    wave('during', { at: 0.5, line: 'l1' }),
    wave('fixed', { at: 3 }),
  ]);
  it('follows chains of lines whatever order clips are stored in', () => {
    expect(startsOf(s)).toEqual({ l1: 1, during: 1.5, fixed: 3, l2: 2.75, after: 5.25 });
  });
  it('shifts attached clips when the language changes', () => {
    expect(startsOf(s, 'fr')).toEqual({ l1: 1, during: 1.5, fixed: 3, l2: 5.25, after: 8.75 });
    expect(layoutScene(s, 'fr').duration).toBeGreaterThan(layoutScene(s, 'en').duration);
  });
  it('survives missing, circular and self anchors', () => {
    const broken = scene([
      wave('missing', { at: 2, line: 'gone' }),
      line('a', { at: 1, line: 'b' }, { en: { text: '', take: take(1) } }),
      line('b', { at: 1, line: 'a' }, { en: { text: '', take: take(1) } }),
      line('self', { at: 1, line: 'self' }, { en: { text: '', take: take(1) } }),
    ]);
    const starts = startsOf(broken);
    expect(starts.missing).toBe(2);
    expect(starts.self).toBe(1);
    for (const start of Object.values(starts)) expect(Number.isFinite(start)).toBe(true);
  });
  it('never starts before the scene', () => {
    expect(startsOf(scene([line('l', { at: 0.2 }, { en: { text: 'hi' } }), wave('w', { at: -1, line: 'l' })])).w).toBe(0);
  });
  it('estimates longer speech for longer text, including scripts without spaces', () => {
    expect(estimateSpeech('A much longer sentence than the other one')).toBeGreaterThan(estimateSpeech('Short one'));
    expect(estimateSpeech('これはとても長い文章です')).toBeGreaterThan(2);
    expect(estimateSpeech('')).toBeGreaterThan(0);
  });
});

describe('project timing', () => {
  const project: Project = {
    ...starterProject(options),
    scenes: [1.01, 2.34, 3.337].map((duration, i) => ({ ...scene([], duration), id: `s${i}` })),
  };
  const layout = layoutProject(project);
  it('keeps every scene on whole frames', () => {
    for (const s of layout.scenes) expect((s.start * FPS) % 1).toBeCloseTo(0, 6);
    expect(layout.frameCount).toBe(layout.scenes.reduce((n, s) => n + Math.round(s.duration * FPS), 0));
  });
  it('gives each frame to exactly one scene, switching on the cut', () => {
    const counts = [0, 0, 0];
    for (let f = 0; f < layout.frameCount; f += 1) counts[layout.scenes.indexOf(sceneAt(layout, f / FPS))] += 1;
    expect(counts).toEqual(layout.scenes.map((s) => Math.round(s.duration * FPS)));
  });
});
