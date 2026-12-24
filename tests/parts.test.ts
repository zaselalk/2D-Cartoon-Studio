import { describe, expect, it } from 'vitest';
import { demoStory } from '../server/providers/demoStory';
import { setPart, updateElement } from '../src/document/edit';
import { plainDrawing } from '../src/document/drawing';
import { changedPart, inColorsOf, newPart, type Part, PART_SLOTS, type PartReply, type PartSlot, type RepartReply, sleeveColor } from '../src/document/parts';
import { type Character, type Project, projectSchema } from '../src/document/schema';
import { applyScript } from '../src/document/storyboard';
import { starterProject, storyProject } from '../src/document/templates';
import type { ScriptReply } from '../src/ai/replies';

const project = starterProject({ name: 'Parts', shape: 'vertical', resolution: 1080 });
const max = project.elements[0] as Character;
const asked = (slot: PartSlot, words = 'something nice') => demoStory('part', { slot, words, character: { name: 'Max', about: '' }, style: '' }) as PartReply;
const made = (slot: PartSlot, words?: string): Part => {
  const result = newPart(slot, words ?? 'something nice', asked(slot, words));
  if ('problems' in result) throw new Error(JSON.stringify(result.problems));
  return result.part;
};
const wearing = (p: Project) => (p.elements[0] as Character).parts;
const nothing: RepartReply = { colors: [], set: [], remove: [], behind: null, hides: null, sleeves: null, front: null };

describe('hair, hats and tops', () => {
  it('are kept with the character, and older cartoons stay as they are', () => {
    expect(projectSchema.parse(project)).toEqual(project);
    let p = project;
    for (const slot of PART_SLOTS) p = setPart(p, max.id, slot, made(slot));
    expect(projectSchema.parse(p)).toEqual(p);
    expect(Object.keys(wearing(p)!).sort()).toEqual(['hair', 'hat', 'top']);
    p = PART_SLOTS.reduce((q, slot) => setPart(q, max.id, slot, null), p);
    expect(p.elements[0]).toEqual(max);
  });

  it('go behind the head, hide hair and dress the arms', () => {
    expect(made('hair').behind).toContain('plait-1');
    expect(made('hat').hides).toEqual({ left: -52, right: -52 });
    expect(made('hat', 'a royal crown')).not.toHaveProperty('hides');
    expect(made('top').sleeves).toEqual({ length: 'long', color: 'top' });
    // What only makes sense on another part is dropped.
    const odd = newPart('hair', '', { ...asked('hair'), hides: { left: 0, right: 0 }, sleeves: { length: 'long', color: 'hair' } });
    expect('part' in odd && Object.keys(odd.part).sort()).toEqual(['about', 'behind', 'drawing', 'front']);
    expect('part' in odd && odd.part.front).not.toHaveProperty('hides');
  });

  it('take the colours of whoever wears them', () => {
    const look = { ...max.look, hair: '#112233', top: '#445566' };
    expect(inColorsOf(made('hair').drawing, look).colors).toMatchObject({ hair: '#112233', ribbon: '#e8543f' });
    expect(sleeveColor(made('top'), look)).toBe('#445566');
    expect(sleeveColor({ ...made('top'), sleeves: { length: 'long', color: 'shirt' } }, look)).toBe('#f4f1ea');
    // The colour of the sleeves need not be on the body.
    const gloves = newPart('top', '', { ...asked('top'), sleeves: { length: 'long', color: 'gloves' }, colors: [...asked('top').colors, { name: 'gloves', hex: '#abcdef' }] });
    expect('part' in gloves && sleeveColor(gloves.part, look)).toBe('#abcdef');
  });

  it('are refused when they could not be worn', () => {
    const problem = (slot: PartSlot, change: (r: PartReply) => PartReply) => {
      const result = newPart(slot, '', change(structuredClone(asked(slot))));
      return 'problems' in result ? result.problems[0].message : 'fine';
    };
    const moved = (dy: number) => (r: PartReply): PartReply => ({ ...r, shapes: [{ ...r.shapes[0], type: 'circle', d: null, numbers: [0, dy, 40] }] });
    expect(problem('hat', moved(-300))).toMatch(/does not touch the head/);
    expect(problem('hat', moved(-600))).toMatch(/must stay within/);
    expect(problem('top', moved(100))).toMatch(/does not cover the body/);
    expect(problem('hair', (r) => ({ ...r, behind: r.shapes.map((s) => s.id) }))).toMatch(/behind the head/);
    expect(problem('top', (r) => ({ ...r, sleeves: { length: 'long', color: 'velvet' } }))).toMatch(/"velvet" is not one of the colours/);
  });

  it('change only where asked', () => {
    const top = made('top');
    const short = changedPart('top', top, { ...nothing, sleeves: { length: 'short', color: 'top' } });
    expect(short).toEqual({ part: { ...top, sleeves: { length: 'short', color: 'top' } } });
    const hair = made('hair');
    const cut = changedPart('hair', hair, { ...nothing, remove: ['tuft'] });
    expect('part' in cut && cut.part.behind).toEqual(hair.behind!.filter((x) => x !== 'tuft'));
    expect('part' in cut && cut.part.drawing.shapes).toEqual(hair.drawing.shapes.filter((s) => s.id !== 'tuft'));
    expect(changedPart('hair', hair, nothing)).toMatchObject({ problems: [{ message: 'Nothing changed' }] });
    const demo = changedPart('hat', made('hat'), demoStory('repart', { slot: 'hat', drawing: plainDrawing(made('hat').drawing), change: 'x' }) as RepartReply);
    expect('part' in demo).toBe(true);
  });

  it('stay on when the script is written again', () => {
    const script = demoStory('script', { topic: 'robot', facts: [] }) as ScriptReply;
    const p = applyScript(storyProject({ name: 'S', shape: 'vertical', resolution: 1080 }), script, 'en');
    const [first] = p.story!.script!.characters;
    const staged = { ...p, elements: [{ ...max, id: first.id, name: first.name }, ...p.elements] };
    const dressed = setPart(staged, first.id, 'hat', made('hat'));
    const renamed = updateElement(dressed, first.id, 'character', (c) => ({ ...c, name: 'Zed' }));
    expect(wearing(renamed)?.hat).toEqual(made('hat'));
  });
});
