import { describe, expect, it } from 'vitest';
import { demoStory, FOUND } from '../server/providers/demoStory';
import { askDrawing, askDrawings, askPart } from '../server/drawings';
import { artOf, needsOf, suggestionFor } from '../src/ai/needs';
import { drawingsReply, type FactsReply, guideReply, type GuideReply, type ScriptReply, type StoryboardReply, storyInputs } from '../src/ai/replies';
import { missingItems } from '../src/ai/work';
import { goBackTo, keepDrawing, setPart, updateElement, versionOf } from '../src/document/edit';
import { factsFrom, usedFacts } from '../src/document/facts';
import { addAsked, applyGuide, describeForGuide, forgetAsked, hasGuide, leftOut } from '../src/document/guide';
import { MOST_EARLIER, type Project, projectSchema } from '../src/document/schema';
import { applyScript, applyStoryboard, plainScript, setStory } from '../src/document/storyboard';
import { acceptArt, backgroundPrompt, clothesToDraw, contextOf, picturePrompt, setArt, setPainting, thingPrompt } from '../src/document/takes';
import { storyProject } from '../src/document/templates';
import { elementsOf } from '../src/elements';
import { looksAlike, TINY } from '../src/elements/likeness';

const valid = (p: Project) => { expect(projectSchema.safeParse(p).error).toBeUndefined(); return p; };
const scripted = (brief = 'The history of Sigiriya') => {
  let p = setStory({ ...storyProject({ name: 'Film', shape: 'vertical', resolution: 1080 }), brief }, { step: 'facts' });
  p = setStory(p, { facts: { notes: '', list: factsFrom(demoStory('facts', { notes: '', findings: FOUND.text }) as FactsReply, FOUND.sources, []) } });
  return applyScript(p, demoStory('script', { topic: brief, facts: usedFacts(p) }) as ScriptReply, 'en', usedFacts(p));
};
const staged = (p = scripted()) => applyStoryboard(p, demoStory('storyboard', { ...plainScript(p.story!.script!), shape: p.shape, note: '' }) as StoryboardReply);
const image = (id: string) => ({ id, kind: 'image' as const, file: `${id}.png`, name: id, width: 90, height: 160 });
const named = <K extends 'thing' | 'picture' | 'place'>(p: Project, kind: K) => elementsOf(p, kind)[0];

describe('the art guide', () => {
  it('comes with the script and is in every request for a painting', () => {
    const p = valid(staged());
    expect(hasGuide(p)).toBe(true);
    const { setting, avoid, colors } = p.guide!;
    const place = elementsOf(p, 'place').find((x) => x.landmark)!;
    for (const prompt of [backgroundPrompt(p, place), thingPrompt(p, named(p, 'thing')), picturePrompt(p, named(p, 'picture'))]) {
      for (const words of [setting, avoid, colors[0].hex, p.style]) expect(prompt).toContain(words);
    }
  });

  it('is in every request for a drawing or clothes, which names the view', () => {
    const p = staged();
    const shared = { style: p.style, guide: p.guide };
    const drawing = askDrawing({ name: 'Cart', about: 'Wood', view: 'front', where: 'The gate', beside: ['Throne'], ...shared }).prompt;
    const both = askDrawings({ things: [{ name: 'Cart', about: '', view: 'side' }, { name: 'Drum', about: '', view: 'corner' }], ...shared }).prompt;
    const coat = askPart({ slot: 'top', words: 'A white coat', wearer: { name: 'Maya', about: '' }, ...shared } as never).prompt;
    for (const prompt of [drawing, both, coat]) for (const words of [p.guide!.setting, p.guide!.colors[0].hex]) expect(prompt).toContain(words);
    expect(drawing).toContain('The gate');
    expect(drawing).toContain('Throne');
    expect(both).toContain('Drum');
  });

  it('can be written for a cartoon that has none, and changes nothing that was made', () => {
    const made = staged();
    const { guide: _, ...without } = made;
    const old = valid({ ...without, elements: without.elements.map((e) => (e.kind === 'place' ? (({ landmark: _l, scale: _s, view: _v, light: _i, ...x }) => x)(e) : e)) });
    const input = describeForGuide(old);
    expect(storyInputs.guide.safeParse(input).error).toBeUndefined();
    const reply = demoStory('guide', input) as GuideReply;
    expect(guideReply.safeParse(reply).error).toBeUndefined();
    const p = valid(applyGuide(old, reply));
    expect(hasGuide(p)).toBe(true);
    expect(p.scenes).toEqual(old.scenes);
    expect(p.elements.map((e) => ('about' in e ? e.about : ''))).toEqual(old.elements.map((e) => ('about' in e ? e.about : '')));
  });

  it('drops colours that are none', () => {
    const p = scripted();
    const reply = demoStory('guide', describeForGuide(p)) as GuideReply;
    const colors = [{ name: 'a', hex: 'ABC' }, { name: 'b', hex: 'red' }, { name: 'c', hex: '#12345G' }];
    expect(applyGuide(p, { ...reply, guide: { ...reply.guide, colors } }).guide!.colors).toEqual([{ name: 'a', hex: '#aabbcc' }]);
  });
});

describe('places', () => {
  it('have their landmark painted in, and name no other place', () => {
    const p = staged();
    const places = elementsOf(p, 'place').filter((x) => x.landmark);
    expect(places.length).toBeGreaterThan(0);
    for (const place of places) {
      const prompt = backgroundPrompt(p, place);
      expect(prompt).toContain(place.landmark);
      for (const other of elementsOf(p, 'place')) if (other !== place && other.about) expect(prompt).not.toContain(other.about);
    }
  });

  it('leave room to stand from every view', () => {
    const p = staged();
    const place = named(p, 'place');
    const prompts = (['level', 'low', 'far', 'high', 'inside'] as const).map((view) => backgroundPrompt(p, { ...place, view }));
    expect(new Set(prompts).size).toBe(5);
    expect(prompts.every((x) => /fills the bottom quarter/.test(x))).toBe(true);
  });

  it('say when a painting came out like another, until it is accepted or painted again', () => {
    const p = staged();
    const { id } = named(p, 'place');
    const doubtful = valid(setPainting(p, id, image('a'), 'Nearly the same.'));
    expect(named(doubtful, 'place').rough).toBe('Nearly the same.');
    expect(named(acceptArt(doubtful, id), 'place').rough).toBeUndefined();
    expect(named(setPainting(doubtful, id, image('b')), 'place').rough).toBeUndefined();
  });

  it('are built in one way', () => {
    let p = staged();
    const place = elementsOf(p, 'place').find((x) => x.pieces.length > 1)!;
    const [first, second] = place.pieces.map((x) => x.elementId);
    p = updateElement(updateElement(p, first, 'thing', (e) => ({ ...e, name: 'Ball', about: 'red' })), second, 'thing', (e) => ({ ...e, name: 'Gate', about: 'ornate, with carved lions' }));
    const ball = elementsOf(p, 'thing').find((e) => e.id === first)!;
    expect(suggestionFor(p, ball)).toEqual({ art: 'painted', why: expect.stringContaining(place.name) });
    expect(artOf(p, { ...ball, art: 'drawn' })).toBe('drawn');
  });
});

describe('looking alike', () => {
  const picture = (at: (x: number, y: number) => number, tint = 0) => ({ width: TINY, height: TINY, data: Uint8ClampedArray.from({ length: TINY * TINY * 4 }, (_, i) => (i % 4 === 3 ? 255 : at((i >> 2) % TINY, Math.floor((i >> 2) / TINY)) + (i % 4 === 0 ? tint : 0))) });
  const rock = (x: number, y: number) => (x > 4 && x < 11 && y > 3 ? 70 : 200 - y * 3);
  const trees = (x: number, y: number) => (x % 5 === 0 && y > 5 ? 40 : 170 + y * 2);
  it('sees the same picture in other colours, and not two different ones', () => {
    expect(looksAlike(picture(rock), picture(rock, 30))).toBe(true);
    expect(looksAlike(picture(rock), picture((x, y) => rock(x, y) + ((x * 7 + y * 3) % 5)))).toBe(true);
    expect(looksAlike(picture(rock), picture(trees))).toBe(false);
  });
  it('does not mind the ground', () => {
    const ground = (at: typeof rock) => (x: number, y: number) => (y > 11 ? 120 : at(x, y));
    expect(looksAlike(picture(ground(rock)), picture(ground(trees)))).toBe(false);
  });
});

describe('what was asked for', () => {
  const script = () => scripted('The history of Sigiriya. Show the frescoes, the lion gate and the water gardens.').story!.script!;
  it('is listed when nothing shows it', () => {
    expect(leftOut(script())).toEqual([expect.stringMatching(/water gardens/i)]);
  });
  it('can be added or let go', () => {
    const [what] = leftOut(script());
    const added = addAsked(script(), what, 'picture', 'new-one');
    expect(added.items!.at(-1)).toMatchObject({ id: 'new-one', kind: 'picture', name: expect.stringMatching(/^Water gardens$/i) });
    expect([leftOut(added), leftOut(forgetAsked(script(), what))]).toEqual([[], []]);
    expect(leftOut({ ...added, items: added.items!.slice(0, -1) })).toEqual([what]);
  });
});

describe('clothes that fit', () => {
  it('are counted, made and taken off', () => {
    const p = staged();
    const all = clothesToDraw(p);
    expect(all.length).toBeGreaterThan(0);
    expect(missingItems(p).filter((i) => i.kind === 'clothes')).toHaveLength(all.length);
    const [{ character, slot }] = all;
    const off = valid(setPart(p, character.id, slot, null));
    expect(clothesToDraw(off)).toHaveLength(all.length - 1);
    expect(needsOf(off).drawn).toBe(needsOf(p).drawn - 1);
  });
});

describe('trying again', () => {
  it('tells what should change, and nothing when there is no wish', () => {
    const p = staged();
    const [place, thing, picture] = [named(p, 'place'), named(p, 'thing'), named(p, 'picture')];
    for (const ask of [(w?: string) => backgroundPrompt(p, place, w), (w?: string) => thingPrompt(p, thing, w), (w?: string) => picturePrompt(p, picture, w)]) {
      expect(ask('Make it taller')).toContain('Make it taller');
      expect(ask(' ')).toBe(ask());
    }
  });

  it('keeps the last few versions, and going back loses none', () => {
    let p = staged();
    const { id } = named(p, 'place');
    for (const name of ['a', 'b', 'c']) p = setPainting(p, id, image(name));
    expect(named(p, 'place').earlier!.map((x) => x.assetId)).toEqual(['b', 'a']);
    p = valid(goBackTo(p, id, { assetId: 'a' }));
    expect(versionOf(named(p, 'place'))).toEqual({ assetId: 'a' });
    expect(named(p, 'place').earlier!.map((x) => x.assetId)).toEqual(['c', 'b']);
    for (const name of 'defghij') p = setPainting(p, id, image(name));
    expect(named(p, 'place').earlier).toHaveLength(MOST_EARLIER);
  });

  it('goes back from a painting to a drawing', () => {
    let p = staged();
    const { id } = named(p, 'thing');
    const drawing = { view: { x: 0, y: 0, width: 100, height: 100 }, colors: { main: '#ff0000' }, shapes: [{ id: 's1', type: 'circle' as const, cx: 50, cy: 50, r: 40, fill: 'main', stroke: null, strokeWidth: 0 }] };
    p = keepDrawing(p, id, drawing as never, false);
    p = setArt(p, id, image('painted'));
    const now = () => elementsOf(p, 'thing').find((e) => e.id === id)!;
    const before = now().earlier!.find((x) => x.drawing)!;
    p = valid(goBackTo(p, id, before));
    expect([now().assetId, !!now().drawing]).toEqual([undefined, true]);
    expect(now().earlier!.map((x) => x.assetId)).toContain('painted');
  });
});

describe('several drawings in one request', () => {
  it('come back named, one for each', () => {
    const things = ['Cart', 'Drum', 'Lamp'].map((name) => ({ name, about: '', view: 'side' as const }));
    const reply = drawingsReply.parse(demoStory('drawings', storyInputs.drawings.parse({ things, style: '' })));
    expect(reply.drawings.map((d) => d.name)).toEqual(['Cart', 'Drum', 'Lamp']);
    expect(storyInputs.drawings.safeParse({ things: [...things, ...things], style: '' }).success).toBe(false);
  });
  it('know what stands beside them', () => {
    const p = staged();
    const place = elementsOf(p, 'place').find((x) => x.pieces.length > 1)!;
    const thing = elementsOf(p, 'thing').find((e) => e.id === place.pieces[0].elementId)!;
    const { where, beside } = contextOf(p, thing);
    expect(where).toContain(place.name);
    expect(beside.length).toBeGreaterThan(0);
  });
});
