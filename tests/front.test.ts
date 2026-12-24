import { describe, expect, it } from 'vitest';
import { demoStory } from '../server/providers/demoStory';
import type { ScriptReply, StoryboardReply } from '../src/ai/replies';
import { setPart, turnTo, updatePlaced } from '../src/document/edit';
import { changedPart, type FrontReply, newPart, type Part, type PartReply, type PartSlot, recolored, type RepartReply, withFront } from '../src/document/parts';
import { layoutProject } from '../src/document/layout';
import { readyFindings } from '../src/document/ready';
import { type Character, type Project, projectSchema } from '../src/document/schema';
import { applyScript, applyStoryboard, hostOf, plainScript } from '../src/document/storyboard';
import { starterProject, storyProject } from '../src/document/templates';
import { evaluate } from '../src/evaluate';

const base = starterProject({ name: 'Front', shape: 'vertical', resolution: 1080 });
const scene = base.scenes[1];
const [entry] = scene.placed;
const from = layoutProject(base).scenes[1].start;
const reply = (slot: PartSlot) => demoStory('part', { slot, words: 'x', character: { name: 'Max', about: '' }, style: '' }) as PartReply;
const part = (slot: PartSlot): Part => {
  const made = newPart(slot, 'x', reply(slot));
  if ('problems' in made) throw new Error(JSON.stringify(made.problems));
  return made.part;
};
const sideOnly = (slot: PartSlot): Part => { const { front: _, ...rest } = part(slot); return rest; };
const poseOf = (p: Project, time: number) => evaluate(p, time).characters.find((c) => c.id === entry.elementId)!;
const alone = (clips: Project['scenes'][number]['clips'] = []): Project => ({ ...base, scenes: [{ ...scene, transition: 'cut', placed: [{ ...entry, x: 900, facing: 'viewer' }], clips, duration: 8 }] });

describe('facing the viewer', () => {
  it('is only there for those who look at us', () => {
    expect(poseOf(base, from + 0.5)).not.toHaveProperty('front');
    expect(poseOf(alone(), 1).front).toEqual({ nod: 0, shake: 0 });
    expect(projectSchema.parse(alone())).toEqual(alone());
  });

  it('gives way to walking, and comes back after it', () => {
    const p = alone([{ id: 'walk', type: 'action', elementId: entry.elementId, action: 'walkTo', toX: 1200, duration: 2, start: { at: 1 } }]);
    expect(poseOf(p, 0.5).front).toBeDefined();
    expect(poseOf(p, 2).front).toBeUndefined();
    expect(poseOf(p, 2).facing).toBe(1);
    expect(poseOf(p, 3.5).front).toBeDefined();
    // Whoever turned away before walking does not turn back to us.
    const away = turnTo(p, scene.id, entry.elementId, 0.2, 'left');
    expect(poseOf(away, 0.5).front).toBeUndefined();
    expect(poseOf(away, 3.5).front).toBeUndefined();
  });

  it('nods and shakes with the face instead of the head', () => {
    const act = (action: 'nod' | 'shakeHead') => alone([{ id: 'a', type: 'action', elementId: entry.elementId, action, duration: 2, start: { at: 0 } }]);
    const looks = (action: 'nod' | 'shakeHead') => Array.from({ length: 20 }, (_, i) => poseOf(act(action), 0.2 + i * 0.08).front!);
    expect(Math.max(...looks('nod').map((f) => f.nod))).toBeGreaterThan(0.5);
    expect(looks('nod').every((f) => f.shake === 0)).toBe(true);
    expect(Math.min(...looks('shakeHead').map((f) => f.shake))).toBeLessThan(-0.5);
  });

  it('waits until everything they wear is drawn from the front', () => {
    const dressed = setPart(alone(), entry.elementId, 'hat', sideOnly('hat'));
    expect(poseOf(dressed, 1).front).toBeUndefined();
    const found = readyFindings(dressed).find((f) => f.id === `front/${entry.elementId}`);
    expect(found?.at?.elementId).toBe(entry.elementId);
    const both = setPart(alone(), entry.elementId, 'hat', part('hat'));
    expect(poseOf(both, 1).front).toBeDefined();
    expect(readyFindings(both).some((f) => f.id.startsWith('front/'))).toBe(false);
    // From the side nobody minds.
    expect(readyFindings(updatePlaced(dressed, scene.id, entry.elementId, { facing: 'left' })).some((f) => f.id.startsWith('front/'))).toBe(false);
  });
});

describe('the view from the front', () => {
  const nothing: RepartReply = { colors: [], set: [], remove: [], behind: null, hides: null, sleeves: null, front: null };

  it('is added without touching the side', () => {
    const hat = sideOnly('hat');
    const answer = demoStory('front', { slot: 'hat', words: 'x', character: { name: 'Max', about: '' }, style: '', part: hat }) as FrontReply;
    // It cannot recolour what is there.
    const made = withFront('hat', hat, { ...answer, colors: [{ name: 'straw', hex: '#000000' }] });
    expect(made).toEqual({ part: { ...hat, front: part('hat').front } });
    expect(withFront('hat', hat, { ...answer, shapes: [{ ...answer.shapes[0], type: 'circle', d: null, numbers: [0, -350, 20] }] })).toHaveProperty('problems');
  });

  it('is checked with the rest, and says where the problem is', () => {
    const bad = reply('top');
    const made = newPart('top', 'x', { ...bad, front: { ...bad.front, shapes: bad.front.shapes.filter((s) => s.id !== 'coat') } });
    expect('problems' in made && made.problems[0].path[0]).toBe('front');
  });

  it('shares its colours and changes along', () => {
    const top = part('top');
    const red = changedPart('top', top, { ...nothing, colors: [{ name: 'shirt', hex: '#ff0000' }] });
    expect('part' in red && [red.part.drawing.colors.shirt, red.part.front?.drawing.colors.shirt]).toEqual(['#ff0000', '#ff0000']);
    const plain = changedPart('top', top, { ...nothing, remove: ['button-1'], front: { set: [], remove: ['button-1'], behind: null, hides: null } });
    expect('part' in plain && [plain.part.drawing, plain.part.front!.drawing].some((d) => d.shapes.some((s) => s.id === 'button-1'))).toBe(false);
    expect(changedPart('top', top, nothing)).toMatchObject({ problems: [{ message: 'Nothing changed' }] });
    const blue = recolored(top, 'button', '#0000ff');
    expect([blue.drawing.colors.button, blue.front!.drawing.colors.button]).toEqual(['#0000ff', '#0000ff']);
    expect(recolored(sideOnly('top'), 'button', '#0000ff')).not.toHaveProperty('front');
  });
});

describe('hosts', () => {
  const script = demoStory('script', { topic: 'robot', facts: [] }) as ScriptReply;
  const hosted = (): Project => applyScript(storyProject({ name: 'H', shape: 'vertical', resolution: 1080 }), { ...script, telling: 'hosted', narrator: null }, 'en');

  it('are the first person when someone explains it all', () => {
    const { story } = hosted();
    expect(hostOf(story!.script!)).toBe(story!.script!.characters[0]);
    expect(hostOf({ ...story!.script!, telling: 'acted' })).toBeUndefined();
  });

  it('look at us in a new cartoon', () => {
    const p = hosted();
    const written = p.story!.script!;
    const host = hostOf(written)!;
    const board = demoStory('storyboard', { ...plainScript(written), shape: p.shape, note: '', host: host.name }) as StoryboardReply;
    const staged = applyStoryboard(p, board);
    const facing = staged.scenes.flatMap((s) => s.placed.filter((c) => c.elementId === host.id).map((c) => c.facing));
    expect(facing.length).toBeGreaterThan(0);
    expect(new Set(facing)).toEqual(new Set(['viewer']));
    // Also when the director forgot to place them.
    const forgotten = applyStoryboard(p, { scenes: board.scenes.map((s) => ({ ...s, cast: [], actions: [] })) });
    const speaks = forgotten.scenes.flatMap((s) => s.placed.filter((c) => c.elementId === host.id).map((c) => c.facing));
    expect(new Set(speaks)).toEqual(new Set(['viewer']));
    expect((staged.elements.find((e) => e.id === host.id) as Character).name).toBe(host.name);
  });
});
