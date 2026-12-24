import { describe, expect, it } from 'vitest';
import { FPS, layoutProject } from '../src/document/layout';
import { ACTIONS, SHAPE_KEYS, type Clip, type Project } from '../src/document/schema';
import { starterProject, syncTestProject } from '../src/document/templates';
import { backgroundRect, evaluate } from '../src/evaluate';
import { formatOf } from '../src/project';

const numbersIn = (value: unknown): number[] =>
  typeof value === 'number' ? [value] : value && typeof value === 'object' ? Object.values(value).flatMap(numbersIn) : [];
const withClips = (clips: Clip[]): Project => {
  const p = syncTestProject('vertical', 1080);
  const elementId = p.elements[0].id;
  return {
    ...p,
    scenes: [{ ...p.scenes[0], clips: clips.map((c) => ('elementId' in c ? { ...c, elementId } : c)) }],
  };
};
const walk = (id: string, at: number, duration: number, toX: number): Clip =>
  ({ id, type: 'action', elementId: '', action: 'walkTo', toX, start: { at }, duration });

describe('evaluate', () => {
  it('fades between scenes, but never opens on black', () => {
    const p = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
    expect(evaluate(p, layoutProject(p).scenes[1].start).fade).toBe(1);
    expect(evaluate({ ...p, scenes: p.scenes.toReversed() }, 0).fade).toBe(0);
  });

  it('gives the same picture for the same time, in any order', () => {
    const project = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
    const { frameCount } = layoutProject(project);
    const forwards = Array.from({ length: frameCount }, (_, f) => JSON.stringify(evaluate(project, f / FPS)));
    const copy: Project = JSON.parse(JSON.stringify(project));
    for (let f = frameCount - 1; f >= 0; f -= 7) expect(JSON.stringify(evaluate(copy, f / FPS))).toBe(forwards[f]);
  });

  it.each(ACTIONS)('keeps every value finite during %s', (action) => {
    const project = withClips([{ id: 'x', type: 'action', elementId: '', action, toX: 700, start: { at: 0.5 }, duration: 1.5 }]);
    for (let f = 0; f < 90; f += 1) {
      for (const n of numbersIn(evaluate(project, f / FPS).characters)) expect(Number.isFinite(n)).toBe(true);
    }
  });

  it('walks without jumps, even when one walk interrupts another', () => {
    const project = withClips([walk('a', 0.5, 3, 900), walk('b', 2, 2, 400), walk('c', 5, 1, 1000)]);
    let last = evaluate(project, 0).characters[0].x;
    for (let f = 1; f < 240; f += 1) {
      const { x } = evaluate(project, f / FPS).characters[0];
      expect(Math.abs(x - last)).toBeLessThan(45);
      last = x;
    }
    expect(last).toBeCloseTo(1000);
  });

  it.each(SHAPE_KEYS)('never shows past the edge of the background in %s', (shape) => {
    const base = starterProject({ name: 'T', shape, resolution: 1080 });
    const image = { id: 'pic', kind: 'image' as const, file: 'pic.png', name: 'pic', width: 1024, height: 1024 };
    const project: Project = {
      ...base,
      assets: [image],
      elements: base.elements.map((e) => (e.id === base.scenes[0].placeId ? { ...e, base: { kind: 'image', assetId: 'pic', ground: 0.8 } } : e)) as Project['elements'],
    };
    const format = formatOf(project);
    const { frameCount } = layoutProject(project);
    for (let f = 0; f < frameCount; f += 3) {
      const { camera, scene } = evaluate(project, f / FPS);
      const edge = backgroundRect(project, scene);
      const halfW = format.viewWidth / camera.zoom / 2;
      const halfH = format.viewHeight / camera.zoom / 2;
      expect(camera.x - halfW).toBeGreaterThanOrEqual(edge.x - 0.01);
      expect(camera.x + halfW).toBeLessThanOrEqual(edge.x + edge.width + 0.01);
      expect(camera.y - halfH).toBeGreaterThanOrEqual(edge.y - 0.01);
      expect(camera.y + halfH).toBeLessThanOrEqual(edge.y + edge.height + 0.01);
    }
  });

  it('follows the lip-sync cues of the active language', () => {
    const base = withClips([{
      id: 'l', type: 'dialogue', elementId: '', start: { at: 1 },
      versions: {
        en: { text: 'hi', take: { assetId: 'a', text: 'hi', duration: 1, mouth: [{ t: 0, shape: 'D' }, { t: 0.5, shape: 'F' }] } },
        fr: { text: 'salut', take: { assetId: 'b', text: 'salut', duration: 1, mouth: [{ t: 0, shape: 'A' }] } },
      },
    }]);
    const mouth = (p: Project, t: number) => evaluate(p, t).characters[0].face.mouth;
    expect([0.9, 1.2, 1.6, 2.1].map((t) => mouth(base, t))).toEqual(['X', 'D', 'F', 'X']);
    expect(mouth({ ...base, activeLanguage: 'fr' }, 1.2)).toBe('A');
  });

  it('ignores cast members and clips whose character was removed', () => {
    const project = { ...starterProject({ name: 'T', shape: 'vertical', resolution: 1080 }), elements: [] } as Project;
    expect(evaluate(project, 1).characters).toEqual([]);
  });
});
