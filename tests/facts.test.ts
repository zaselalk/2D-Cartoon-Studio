import { describe, expect, it } from 'vitest';
import { demoStory, FOUND } from '../server/providers/demoStory';
import { demoThing } from '../server/providers/demoPictures';
import type { AdditionsReply, FactsReply, ItemsReply, ScriptReply, StoryboardReply } from '../src/ai/replies';
import { needsOf } from '../src/ai/needs';
import { missingItems } from '../src/ai/work';
import { doubtful, factsFrom, givesAmount, isReal, numbersIn, soundsReal, unsupportedNumbers, usedFacts } from '../src/document/facts';
import { trimClip } from '../src/document/edit';
import { layoutProject } from '../src/document/layout';
import { type Project, projectSchema } from '../src/document/schema';
import {
  applyAdditions, applyItems, applyScene, applyScript, applyStoryboard, describeForAdditions, describePlace, describeScene, keepScripted, plainScript, setScript, setStory, unseenItems,
} from '../src/document/storyboard';
import { artToMake, backgroundPrompt, isMade, paintingNear, setArt, setPainting } from '../src/document/takes';
import { storyProject } from '../src/document/templates';
import { elementsOf, findElement } from '../src/elements';
import { cutOut, type Pixels } from '../src/elements/cutout';
import { evaluate } from '../src/evaluate';

const OPTIONS = { name: 'Untitled cartoon', shape: 'vertical', resolution: 1080 } as const;
const valid = (p: Project) => {
  expect(projectSchema.safeParse(p).error).toBeUndefined();
  for (let t = 0; t < layoutProject(p).duration; t += 0.4) evaluate(p, t);
  return p;
};
const asked = () => {
  const p = setStory({ ...storyProject(OPTIONS), brief: 'The history of Sigiriya' }, { step: 'facts' });
  const reply = demoStory('facts', { notes: 'The gate has paws of brick.\n- It opened late', findings: FOUND.text }) as FactsReply;
  return setStory(p, { facts: { notes: '', list: factsFrom(reply, FOUND.sources, []) } });
};
const scripted = (p = asked()) => {
  const facts = usedFacts(p);
  return applyScript(p, demoStory('script', { topic: p.brief, facts }) as ScriptReply, 'en', facts);
};
const staged = (p = scripted(), change: (r: StoryboardReply) => void = () => {}) => {
  const reply = demoStory('storyboard', { ...plainScript(p.story!.script!), shape: p.shape, note: '' }) as StoryboardReply;
  change(reply);
  return applyStoryboard(p, reply);
};
const image = (id: string) => ({ id, kind: 'image' as const, file: `${id}.png`, name: id, width: 100, height: 100 });
const byName = (p: Project, name: string) => p.elements.find((e) => e.name === name)!;

describe('facts', () => {
  it('are only suggested for ideas about something real', () => {
    expect(['The history of Sigiriya', 'How do volcanoes work?', 'Kashyapa, king in 477 CE'].map(soundsReal)).toEqual([true, true, true]);
    expect(soundsReal('A girl builds a robot that can only tell the truth')).toBe(false);
    expect(['A doctor at a hospital advice about sugar', 'Too much salt', 'Is butter good for you?', 'Inflation for kids', 'The new law on scooters', 'Why gravity pulls'].every(soundsReal)).toBe(true);
    expect(['My mother-in-law and the robot', 'A lawn mower falls in love', 'Two friends share a cake'].some(soundsReal)).toBe(false);
    const p = asked();
    expect([isReal(p), isReal(setStory(p, { real: false }))]).toEqual([true, false]);
  });

  it('are missed where a number is claimed without any', () => {
    expect(['10 spoons', 'It holds ten whole spoonfuls.', 'Half a million people'].every(givesAmount)).toBe(true);
    expect(['One day, two friends met.', 'Someone often listens.'].some(givesAmount)).toBe(false);
    const { script } = scripted(asked()).story!;
    expect(doubtful(script!, [])).toBeGreaterThan(0);
  });

  it('keep their source, and say when there is none', () => {
    const list = asked().story!.facts!.list;
    expect(list.slice(0, 2)).toMatchObject([{ from: 'notes', text: 'The gate has paws of brick.' }, { from: 'notes', text: 'It opened late' }]);
    expect(list.find((f) => /477/.test(f.text))).toMatchObject({ from: 'web', source: FOUND.sources[1] });
    const odd = factsFrom({ facts: [
      { text: 'No page', from: 'web', source: null }, { text: 'Wrong page', from: 'web', source: 9 }, { text: 'Bad link', from: 'web', source: 1 }, { text: ' no PAGE ', from: 'web', source: null },
    ] }, [{ url: 'javascript:alert(1)', title: 'x' }], []);
    expect(odd).toHaveLength(3);
    expect(odd.every((f) => f.source === undefined)).toBe(true);
  });

  it('added by the user survive another search', () => {
    const mine = { id: 'mine', text: 'I was there.', from: 'you' as const, use: true };
    expect(factsFrom({ facts: [{ text: 'New', from: 'notes', source: null }] }, [], [mine, { ...mine, id: 'old', from: 'web' }]).map((f) => f.text)).toEqual(['I was there.', 'New']);
  });

  it('reach the writer only when ticked, and lines remember theirs', () => {
    const p = asked();
    const without = setStory(p, { facts: { notes: '', list: p.story!.facts!.list.map((f) => ({ ...f, use: !/477/.test(f.text) })) } });
    expect(usedFacts(without)).toHaveLength(usedFacts(p).length - 1);
    const line = (q: Project) => q.story!.script!.scenes[0].lines[1];
    expect(line(scripted(p)).facts).toEqual([usedFacts(p).find((f) => /477/.test(f.text))!.id]);
    expect(doubtful(scripted(p).story!.script!, usedFacts(p))).toBe(0);
    // The demo still writes 477, which is now in no approved fact: a line and the words on screen.
    expect(doubtful(scripted(without).story!.script!, usedFacts(without))).toBe(2);
  });

  it('are compared with a line number by number', () => {
    expect(numbersIn('In 477, about 1,500 men and 3.5 tons. 20.')).toEqual(['477', '1500', '3.5', '20']);
    const facts = [{ id: 'a', text: 'It is 1500 years old.', from: 'you' as const, use: true }, { id: 'b', text: 'Built in 477.', from: 'you' as const, use: true }];
    expect(unsupportedNumbers('1,500 years', ['a'], facts)).toEqual([]);
    expect(unsupportedNumbers('Built in 477', ['a'], facts)).toEqual(['477']);
    expect(unsupportedNumbers('Built in 477', undefined, facts)).toEqual(['477']);
  });
});

describe('a script with more than people', () => {
  it('has a narrator, things, pictures, words and places, and says what it needs', () => {
    const p = valid(scripted());
    const script = p.story!.script!;
    expect(script).toMatchObject({ telling: 'mixed', narrator: { name: 'Narrator' } });
    expect(script.places!.map((x) => [x.name, x.way])).toEqual([['Sigiriya', 'pieces'], ['Palace terrace', 'picture']]);
    expect(script.scenes[0].placeId).toBe(script.scenes[2].placeId);
    expect(needsOf(p)).toMatchObject({ lines: 8, speakers: 2, places: 2, things: 3, real: true });
    expect(needsOf(p).drawn + needsOf(p).painted).toBe(5);
  });

  it('keeps the same things when it is written again', () => {
    const [a, b] = [scripted(), scripted(scripted())];
    const again = scripted(a);
    const ids = (p: Project) => [...p.story!.script!.items!, ...p.story!.script!.places!, ...p.story!.script!.places!.flatMap((x) => x.pieces), p.story!.script!.narrator!].map((x) => x.id);
    expect(ids(again)).toEqual(ids(a));
    expect(ids(b)).not.toEqual(ids(a));
  });

  it('remembers how a thing is to be made before there are scenes', () => {
    const p = scripted();
    const throne = p.story!.script!.items!.find((x) => x.name === 'Throne')!;
    const decided = { ...keepScripted(p, throne.id), elements: keepScripted(p, throne.id).elements.map((e) => (e.id === throne.id && e.kind === 'thing' ? { ...e, art: 'drawn' as const } : e)) };
    expect(findElement(valid(staged(decided)), throne.id)).toMatchObject({ art: 'drawn', scripted: true });
  });

  it('changes a place in every scene set there', () => {
    const script = scripted().story!.script!;
    const changed = describePlace(script, script.scenes[0].id, 'A desert');
    expect(changed.scenes.map((s) => s.place === 'A desert')).toEqual([true, false, true]);
    expect(changed.places![0].about).toBe('A desert');
  });
});

describe('staging every kind of element', () => {
  it('shows things, pictures and words, and never the narrator', () => {
    const p = valid(staged());
    const narrator = p.story!.script!.narrator!.id;
    expect(findElement(p, narrator)?.kind).toBe('narrator');
    expect(p.scenes.some((s) => s.placed.some((c) => c.elementId === narrator))).toBe(false);
    expect(p.scenes[1].placed.map((c) => findElement(p, c.elementId)!.name)).toEqual(['King Kashyapa', 'Throne']);
    expect(unseenItems(p)).toEqual([]);
    const { scenes } = layoutProject(p);
    const at = (scene: number, line: number) => {
      const lines = scenes[scene].clips.filter((c) => c.clip.type === 'dialogue');
      return evaluate(p, scenes[scene].start + lines[line].start + 0.8).elements.map((e) => findElement(p, 'elementId' in e ? e.elementId : e.id)!.name);
    };
    expect(at(0, 0)).not.toContain('477 CE');
    expect(at(0, 1)).toContain('477 CE');
    expect(at(2, 0)).toContain('Lion Gate');
    expect(at(2, 1)).not.toContain('Lion Gate');
    expect(at(2, 1)).toContain('Frescoes');
  });

  it('builds a place once and uses it in both of its scenes', () => {
    const p = staged();
    expect(p.scenes[0].placeId).toBe(p.scenes[2].placeId);
    const place = findElement(p, p.scenes[0].placeId)!;
    expect(place.kind === 'place' && place.pieces.map((x) => [findElement(p, x.elementId)!.name, x.depth > 0])).toEqual([['Sigiriya rock', true], ['Palm tree', false]]);
    expect(backgroundPrompt(p, 'Jungle', place as never)).toContain('Leave these out completely, because they are added later: Sigiriya rock, Palm tree.');
  });

  it('keeps pictures and what the user added when staged again', () => {
    let p = staged();
    p = setArt(p, byName(p, 'Throne').id, image('t'), 'Look here');
    p = { ...p, elements: [...p.elements, { id: 'own', kind: 'thing', name: 'My cat', height: 0.3, ratio: 1 }], scenes: p.scenes.map((s, i) => (i ? s : { ...s, placed: [...s.placed, { elementId: 'own', x: 900, facing: 'left' }] })) };
    const again = valid(staged(p));
    expect(byName(again, 'Throne')).toMatchObject({ assetId: 't', rough: 'Look here' });
    expect(again.scenes[0].placed.some((c) => c.elementId === 'own')).toBe(true);
    expect(elementsOf(again, 'thing')).toHaveLength(4);
  });

  it('shortens what would never fit and forgives names it does not know', () => {
    const p = valid(staged(scripted(), (r) => {
      r.scenes[1].shows = [
        { item: 'throne', line: 99, delay: -5, until: -3, enter: 'none', exit: 'none', place: 'off right', facing: null, lift: 50, size: 90, front: true, motion: null, position: null },
        { ...r.scenes[1].shows[0], item: 'Dragon' },
      ];
      r.scenes[1].moves = [{ item: 'Dragon', line: 0, delay: 0, seconds: 1, to: 'left', lift: null, size: null }, { item: 'Throne', line: 1, delay: 0, seconds: 0, to: 'left', lift: null, size: null }];
    }));
    const throne = p.scenes[1].placed.find((c) => c.elementId === byName(p, 'Throne').id)!;
    expect(throne.x).toBeGreaterThan(1300);
    expect(throne.scale! * 0.85).toBeLessThan(2.7);
    expect(p.scenes[1].clips.filter((c) => c.type === 'move')).toHaveLength(1);
  });

  it('lets something stay until a line, however long the lines before it take', () => {
    const p = staged();
    const scene = p.scenes[2];
    const shown = scene.clips.find((c) => c.type === 'show' && c.elementId === byName(p, 'Lion Gate').id)!;
    const end = (q: Project) => {
      const { clips } = layoutProject(q).scenes[2];
      return [clips.find((c) => c.clip.id === shown.id)!.end, clips.filter((c) => c.clip.type === 'dialogue')[1].start];
    };
    expect(end(p)[0]).toBeCloseTo(end(p)[1], 5);
    const longer = { ...p, scenes: p.scenes.with(2, { ...scene, clips: scene.clips.map((c) => (c.type === 'dialogue' && c === scene.clips.find((x) => x.type === 'dialogue') ? { ...c, versions: { en: { text: 'A much, much longer first line than there was before in this very scene.' } } } : c)) }) };
    expect(end(longer)[0]).toBeGreaterThan(end(p)[0]);
    expect(end(longer)[0]).toBeCloseTo(end(longer)[1], 5);
    // Dragging its end sets a length instead.
    const dragged = valid(trimClip(p, scene.id, shown.id, 'end', 1.5));
    expect(dragged.scenes[2].clips.find((c) => c.id === shown.id)).not.toHaveProperty('until');
  });

  it('gives AI one scene with everything in it, and takes it back unchanged', () => {
    const p = staged();
    for (const scene of p.scenes) {
      const after = valid(applyScene(p, scene.id, describeScene(p, scene)));
      const layout = (q: Project) => layoutProject(q).scenes.find((s) => s.scene.id === scene.id)!.clips;
      expect(layout(after)).toEqual(layout(p));
      expect(after.scenes.find((s) => s.id === scene.id)!.placed).toEqual(scene.placed);
    }
  });
});

describe('scripts from before there were things', () => {
  const old = () => {
    const p = applyScript(storyProject(OPTIONS), demoStory('script', { topic: 'robot', facts: [] }) as ScriptReply, 'en');
    const plain = setScript(p, ({ items: _, places: __, telling: ___, ...s }) => ({ ...s, scenes: s.scenes.map(({ placeId: ____, ...x }) => ({ ...x, lines: x.lines.map((l, i) => (i ? l : { ...l, text: 'Look at my new Lamborghini!' })) })) }));
    return valid(staged(plain));
  };

  it('get their things without a line changing, and then into the picture', () => {
    const p = old();
    expect(unseenItems(p)).toEqual([]);
    const found = valid(applyItems(p, demoStory('items', plainScript(p.story!.script!)) as ItemsReply));
    expect(found.story!.script!.scenes).toEqual(p.story!.script!.scenes);
    expect(found.scenes).toBe(p.scenes);
    const unseen = unseenItems(found);
    expect(unseen.map((x) => x.name)).toEqual(['Lamborghini', 'Guitar']);
    const added = valid(applyAdditions(found, unseen, demoStory('additions', describeForAdditions(found, unseen)) as AdditionsReply));
    expect(unseenItems(added)).toEqual([]);
    const car = byName(added, 'Lamborghini');
    expect(missingItems(added).filter((x) => x.kind === 'element')).toContainEqual({ kind: 'element', elementId: car.id });
    // Nothing that was there has moved.
    added.scenes.forEach((s, i) => { for (const c of p.scenes[i].clips) expect(s.clips).toContainEqual(c); });
  });
});

describe('making things and pictures', () => {
  it('counts each once, and matches it to the place it is seen in', () => {
    let p = staged();
    expect(artToMake(p).map((e) => e.name).sort()).toEqual(['Frescoes', 'Lion Gate', 'Palm tree', 'Sigiriya rock', 'Throne']);
    expect(missingItems(p)).toHaveLength(8 + 2 + 5);
    p = setPainting(p, p.scenes[0].placeId, image('jungle'));
    p = setPainting(p, p.scenes[1].placeId, image('terrace'));
    expect(paintingNear(p, byName(p, 'Sigiriya rock').id)?.id).toBe('jungle');
    expect(paintingNear(p, byName(p, 'Throne').id)?.id).toBe('terrace');
    p = setArt(p, byName(p, 'Throne').id, image('t'));
    expect(artToMake(p).filter(isMade).map((e) => e.name)).toEqual(['Throne']);
    expect(missingItems(p)).toHaveLength(8 + 4);
  });
});

// --- Cut-outs ----------------------------------------------------------------

const paint = (size: number, colorAt: (x: number, y: number) => number[]): Pixels => {
  const data = new Uint8ClampedArray(size * size * 4);
  for (let y = 0; y < size; y += 1) for (let x = 0; x < size; x += 1) { const c = colorAt(x, y); data.set([c[0], c[1], c[2], c[3] ?? 255], (y * size + x) * 4); }
  return { width: size, height: size, data };
};
const at = ({ width, data }: Pixels, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 4)];
const PINK = [255, 0, 255];
const mix = (a: number[], b: number[], k: number) => a.map((v, i) => v * k + b[i] * (1 - k));

describe('cut-outs', () => {
  /** A dark ring with soft edges on pink, whose hole is pink as well. */
  const ring = () => paint(100, (x, y) => {
    const d = Math.abs(Math.hypot(x - 50, y - 50) - 25) - 8;
    return mix([40, 120, 40], PINK, Math.max(0, Math.min(1, 0.5 - d)));
  });

  it('removes the plain colour, also inside, and trims the rest', () => {
    const { picture, problem } = cutOut(ring());
    expect(problem).toBeUndefined();
    expect(picture.width).toBeGreaterThan(64);
    expect(picture.width).toBeLessThan(70);
    const middle = Math.floor(picture.width / 2);
    expect(at(picture, middle, middle)[3]).toBe(0);
    expect(at(picture, middle, 8)).toEqual([40, 120, 40, 255]);
  });

  it('leaves no rim of that colour on soft edges and thin lines', () => {
    const line = paint(100, (x, y) => (y > 20 && y < 80 ? mix([20, 20, 30], PINK, [0.4, 1, 0.4][x - 49] ?? 0) : PINK));
    for (const { picture } of [cutOut(ring()), cutOut(line)]) {
      for (let i = 0; i < picture.data.length; i += 4) {
        const [r, g, b, a] = picture.data.subarray(i, i + 4);
        if (a > 40) expect(Math.min(r, b) - g).toBeLessThan(30);
      }
    }
    const { picture } = cutOut(line);
    expect(at(picture, Math.floor(picture.width / 2), 30)[3]).toBeGreaterThan(230);
  });

  it('keeps thin lines that took on the colour, but not shadows', () => {
    const spoiled = paint(100, (x, y) => (y > 70 && y < 90 && x > 10 && x < 90 ? [150, 0, 150] : y > 20 && y < 60 && x > 48 && x < 51 ? [110, 0, 110] : x > 20 && x < 30 && y > 20 && y < 60 ? [40, 120, 40] : PINK));
    const { picture } = cutOut(spoiled);
    // The green bar and the line are left, the shadow below them is not.
    expect([picture.width, picture.height]).toEqual([30, 39]);
    const [r, , b, a] = at(picture, 28, 20);
    expect(Math.max(r, b)).toBeLessThan(10);
    expect(a).toBeGreaterThan(130);
  });

  it('keeps white parts when the background came out white', () => {
    const { picture } = cutOut(paint(60, (x, y) => (x < 10 || x > 50 || y < 10 || y > 50 ? [255, 255, 255] : x > 25 && x < 35 && y > 25 && y < 35 ? [255, 255, 255] : [30, 60, 160])));
    expect(at(picture, 20, 20)).toEqual([255, 255, 255, 255]);
    expect(picture.width).toBe(41);
  });

  it('only trims a picture that is see-through already', () => {
    const { picture, problem } = cutOut(paint(50, (x, y) => (x > 9 && x < 20 && y > 4 && y < 40 ? [255, 0, 255, 200] : [0, 0, 0, 0])));
    expect([picture.width, picture.height, at(picture, 3, 3), problem]).toEqual([10, 35, [255, 0, 255, 200], undefined]);
  });

  it('says when it looks wrong', () => {
    expect(cutOut(paint(60, () => PINK)).problem).toMatch(/Nothing was left/);
    expect(cutOut(paint(60, (x, y) => [(x * 37 + y * 91) % 256, (x * 53) % 256, (y * 77) % 256])).problem).toMatch(/no plain background/);
    expect(cutOut(paint(60, (x, y) => (y > 30 && x > 10 && x < 50 ? [30, 60, 160] : PINK))).problem).toMatch(/reaches the edge/);
  });

  it('works on what the demo paints', () => {
    expect(demoThing('A throne. exactly #ff00ff:')!.length).toBeGreaterThan(1000);
    expect(demoThing('A throne')).toBeUndefined();
  });
});
