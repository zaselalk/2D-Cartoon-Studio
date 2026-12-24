import { describe, expect, it } from 'vitest';
import { addAsset, addClip, addToScene, setLineText, updateElement, updateScene } from '../src/document/edit';
import { layoutProject } from '../src/document/layout';
import { readyFindings } from '../src/document/ready';
import { type Clip, type Placed, type Project, projectSchema } from '../src/document/schema';
import { allLines, setTake, showLanguage, addLanguage } from '../src/document/takes';
import { makeElement, NEW_LINE, starterProject } from '../src/document/templates';

const sound = (id: string) => ({ id, kind: 'audio' as const, file: `${id}.wav`, name: id });
/** A starter cartoon with nothing left to do. */
const start = starterProject({ name: 'Film', shape: 'vertical', resolution: 1080 });
const base = allLines(start).reduce((p, { scene, clip }) => {
  const { text } = clip.versions.en;
  return setTake(p, scene.id, clip.id, 'en', sound(`s-${clip.id}`), { assetId: `s-${clip.id}`, text, duration: 2, mouth: [] });
}, start);
const [scene] = base.scenes;
const [first] = allLines(base);
const ids = (p: Project, ...more: [Parameters<typeof readyFindings>[1]?]) => readyFindings(p, ...more).map((f) => f.id);
const withThing = (placed: Partial<Placed>, clips: Clip[] = []) => {
  const bowl = { ...makeElement('thing', 'Bowl', 'en'), id: 'bowl', height: 0.4, ratio: 1 };
  let p = addToScene({ ...base, elements: [...base.elements, bowl as Project['elements'][number]] }, scene.id, 'bowl');
  p = updateScene(p, scene.id, (s) => ({ ...s, placed: s.placed.map((c) => (c.elementId === 'bowl' ? { ...c, ...placed } : c)) }));
  return clips.reduce((q, c) => addClip(q, scene.id, c), p);
};
const usable = (p: Project) => { expect(projectSchema.safeParse(p).error).toBeUndefined(); return p; };

describe('Ready to export?', () => {
  it('has nothing to say about a finished cartoon', () => expect(readyFindings(base)).toEqual([]));

  it('finds lines without a voice, with other words, and with none', () => {
    expect(ids(setLineText(base, first.scene.id, first.clip.id, 'Something else.'))).toEqual(['changed']);
    expect(ids(start)).toContain('silent');
    for (const text of [NEW_LINE, '  ']) {
      const p = setLineText(base, first.scene.id, first.clip.id, text);
      const [found] = readyFindings(p);
      expect([found.id, found.at?.clipId]).toEqual([`empty/${first.clip.id}`, first.clip.id]);
      expect(ids(usable(found.fix!.change(p)))).toEqual([]);
    }
  });

  it('does not take a line that waits for its translation for an empty one', () => {
    expect(ids(showLanguage(addLanguage(base, 'ta'), 'ta'))).toEqual(['untranslated']);
  });

  it('names what is not made yet', () => {
    const p = updateElement(withThing({}), 'bowl', 'thing', (e) => ({ ...e, about: 'White china' }));
    expect(readyFindings(p)).toMatchObject([{ id: 'things', text: 'Not made yet: Bowl' }]);
    const made = updateElement(addAsset(p, { id: 'pic', kind: 'image', file: 'pic.png', name: 'pic', width: 10, height: 10 }), 'bowl', 'thing', (e) => ({ ...e, assetId: 'pic' }));
    expect(ids(made)).toEqual([]);
  });

  it('notices a thing that is cut off, and moves it in', () => {
    const p = withThing({ x: 1330 });
    const [found] = readyFindings(p);
    expect(found).toMatchObject({ id: `${scene.id}/bowl`, at: { sceneId: scene.id, elementId: 'bowl' } });
    expect(ids(usable(found.fix!.change(p)))).toEqual([]);
  });

  it('leaves alone what waits outside, glides in or is larger than the picture', () => {
    expect(ids(withThing({ x: 1900 }))).toEqual([]);
    expect(ids(withThing({ x: 1900 }, [{ id: 'in', type: 'move', elementId: 'bowl', toX: 960, start: { at: 0 }, duration: 3 }]))).toEqual([]);
    expect(ids(withThing({ x: 960, scale: 6 }))).toEqual([]);
  });

  it('notices someone who has walked away and still speaks', () => {
    const { clips } = layoutProject(base).scenes[0];
    const line = clips.find((c) => c.clip.type === 'dialogue')!;
    const id = (line.clip as Extract<Clip, { type: 'dialogue' }>).elementId;
    const still = updateScene(base, scene.id, (s) => ({ ...s, clips: s.clips.filter((c) => c.type !== 'camera' && c.type !== 'action') }));
    const held = addClip(still, scene.id, { id: 'held', type: 'camera', shot: 'wide', x: 960, start: { at: 0 }, duration: 1, ease: 0 });
    const gone = updateScene(held, scene.id, (s) => ({ ...s, placed: s.placed.map((c) => (c.elementId === id ? { ...c, x: 300 } : c)) }));
    expect(ids(gone)).toContain(line.clip.id);
    // A close look at whoever listens is a choice.
    const other = scene.placed.find((c) => c.elementId !== id)!.elementId;
    const listening = updateScene(gone, scene.id, (s) => ({ ...s, clips: s.clips.map((c) => (c.id === 'held' && c.type === 'camera' ? { ...c, shot: 'close' as const, x: undefined, target: other } : c)) }));
    expect(ids(listening)).not.toContain(line.clip.id);
  });

  it('knows a voice made for another language', () => {
    const arabic = readyFindings(base, () => ({ id: 'x', language: 'ar-EG' }));
    expect(arabic[0].text).toMatch(/ has an Arabic voice$/);
    expect(ids(base, () => ({ id: 'x', language: 'en-GB' }))).toEqual([]);
    expect(ids(base, () => ({ id: 'x' }))).toEqual([]);
  });
});
