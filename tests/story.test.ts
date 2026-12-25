import { describe, expect, it } from 'vitest';
import type { ScriptReply, StoryboardReply } from '../src/ai/replies';
import { mouthFromLoudness, speechEnd, wavOf } from '../src/ai/speech';
import { missingItems } from '../src/ai/work';
import { demoStory } from '../server/providers/demoStory';
import { describeElement, setLineText, updateElement, updateScene } from '../src/document/edit';
import { elementsOf, findElement } from '../src/elements';
import { estimateSpeech, layoutProject } from '../src/document/layout';
import { type ClipOf, type Project, projectSchema } from '../src/document/schema';
import { applyScene, applyScript, applyStoryboard, describePlace, describeScene, lengthGap, plainScript, scriptSeconds, setScript } from '../src/document/storyboard';
import {
  addLanguage, allLines, applyTranslation, editMouth, linesToTranslate, linesToVoice, moveMouth, placesOf, removeLanguage, setPainting, setTake,
  shapeAt, showLanguage, splitMouth,
} from '../src/document/takes';
import { starterProject, storyProject } from '../src/document/templates';
import { evaluate, wideWidth } from '../src/evaluate';
import type { ThingPose } from '../src/elements/thing';

const OPTIONS = { name: 'Untitled cartoon', shape: 'vertical', resolution: 1080 } as const;
const SCRIPT = demoStory('script', { topic: 'A robot', facts: [] }) as ScriptReply;
const scripted = (p: Project = storyProject(OPTIONS)) => applyScript(p, SCRIPT, 'en');
const directions = (p: Project) => demoStory('storyboard', { ...plainScript(p.story!.script!), shape: p.shape }) as StoryboardReply;
const staged = (p = scripted(), change: (r: StoryboardReply) => void = () => {}) => {
  const reply = directions(p);
  change(reply);
  return applyStoryboard(p, reply);
};
const sound = (id: string) => ({ id, kind: 'audio' as const, file: `${id}.wav`, name: id });
const voiced = (p: Project, clipId: string, language = 'en') => {
  const { scene, clip } = allLines(p).find((l) => l.clip.id === clipId)!;
  const { text } = clip.versions[language];
  return setTake(p, scene.id, clipId, language, sound(`s-${clipId}`), { assetId: `s-${clipId}`, text, duration: 2, mouth: [{ t: 0, shape: 'X' }, { t: 0.5, shape: 'D' }, { t: 1, shape: 'B' }] });
};
/** A saved project has to survive its own checks and be drawable. */
const usable = (p: Project) => {
  expect(projectSchema.safeParse(p).error).toBeUndefined();
  for (let t = 0; t < layoutProject(p).duration; t += 0.5) evaluate(p, t);
  return p;
};

describe('script', () => {
  it('names an untitled cartoon, but keeps a name that was chosen', () => {
    expect(scripted().name).toBe(SCRIPT.title);
    expect(scripted({ ...storyProject(OPTIONS), name: 'Mine' }).name).toBe('Mine');
  });

  it('copes with odd colours, repeated people and unknown speakers', () => {
    const reply = structuredClone(SCRIPT);
    Object.assign(reply.characters[0], { skin: 'brown', hair: 'ABC', top: 'F2B632' });
    reply.characters.push({ ...reply.characters[0], name: ' pip ' });
    reply.scenes[0].lines.push({ character: 'Nobody', text: 'Hi', facts: [] });
    const { script } = usable(applyScript(storyProject(OPTIONS), reply, 'en')).story!;
    expect(script!.characters).toHaveLength(2);
    expect(script!.characters[0].look).toMatchObject({ hair: '#aabbcc', top: '#f2b632', height: 0.68 });
    expect(script!.scenes[0].lines).toHaveLength(3);
  });

  it('keeps the ids of what a rewrite leaves alone', () => {
    const before = scripted();
    const reply = structuredClone(SCRIPT);
    reply.scenes[0].lines[1].text = 'Something new.';
    const after = applyScript(before, reply, 'en');
    const ids = (p: Project) => p.story!.script!.scenes[0].lines.map((l) => l.id);
    expect(after.story!.script!.characters.map((c) => c.id)).toEqual(before.story!.script!.characters.map((c) => c.id));
    expect(ids(after)[0]).toBe(ids(before)[0]);
    expect(ids(after)[1]).not.toBe(ids(before)[1]);
  });
});

describe('storyboard', () => {
  it('stages every line in order without overlaps', () => {
    for (const shape of ['vertical', 'widescreen', 'square'] as const) {
      const p = usable(staged(scripted({ ...storyProject({ ...OPTIONS, shape }) })));
      expect(p.scenes).toHaveLength(2);
      expect(allLines(p).map((l) => l.clip.versions.en.text)).toEqual(SCRIPT.scenes.flatMap((s) => s.lines.map((l) => l.text)));
      for (const { clips } of layoutProject(p).scenes) {
        const lines = clips.filter((c) => c.clip.type === 'dialogue');
        lines.slice(1).forEach((l, i) => expect(l.start).toBeGreaterThanOrEqual(lines[i].end));
      }
    }
  });

  it('shows a walk in from outside the picture without swinging the camera', () => {
    const p = staged();
    const walker = p.scenes[0].placed[0];
    expect(walker.x).toBeLessThan(960 - 360);
    const start = evaluate(p, 0);
    expect(start.camera.x).toBeCloseTo(960, 0);
    expect(evaluate(p, 2.5).characters[0].x).toBeGreaterThan(660);
  });

  it('keeps things whole in the picture, however far to the side they go', () => {
    for (const shape of ['vertical', 'widescreen', 'square'] as const) {
      const item = { id: 'bowl', kind: 'thing' as const, name: 'Bowl', about: 'White', height: 0.3, scenes: [] };
      const start = setScript(scripted({ ...storyProject({ ...OPTIONS, shape }) }), (s) => ({ ...s, items: [item] }));
      const p = usable(staged(start, ({ scenes: [s] }) => {
        s.cast = [{ character: 'Pip', place: 'far left', facing: 'right', distance: null, lift: null }];
        s.actions = [];
        s.shows = [{ item: item.name, line: 1, delay: 0, until: null, enter: 'none', exit: 'none', place: 'far right', facing: null, lift: null, size: 2, front: null, position: null, motion: null }];
        s.moves = [];
      }));
      const { camera, elements } = evaluate(p, 0);
      const thing = elements.find((e) => e.kind === 'thing' && e.elementId === item.id) as ThingPose;
      expect(thing.x + thing.width / 2, shape).toBeLessThanOrEqual(camera.x + wideWidth(shape) / 2 + 1);
    }
  });

  it('puts what is raised on top of the thing at the same place, however wide that is', () => {
    const things = [['Throne', 0.95], ['Monkey', 0.4], ['Bird', 0.3]].map(([name, height]) => ({ id: String(name), kind: 'thing' as const, name: String(name), about: 'x', height: Number(height), scenes: [] }));
    const start = setScript(scripted(storyProject({ ...OPTIONS, shape: 'vertical' })), (s) => ({ ...s, items: things }));
    const show = (item: string, place: 'left' | 'right', lift: number | null) => ({ item, line: 0, delay: 0, until: null, enter: 'none' as const, exit: 'none' as const, place, facing: null, lift, size: null, front: null, position: null, motion: null });
    const p = usable(staged(start, ({ scenes: [s] }) => {
      s.cast = [{ character: 'Pip', place: 'left', facing: 'right', distance: null, lift: null }];
      s.actions = [{ character: 'Pip', action: 'walkTo', line: 1, delay: 0, seconds: 1, to: 'right', facing: null, distance: null, lift: 0.95 }];
      s.shows = [show('Monkey', 'right', 0.45), show('Throne', 'right', null), show('Bird', 'left', 1)];
      s.moves = [];
    }));
    const [scene] = p.scenes;
    const at = (id: string) => scene.placed.find((c) => c.elementId === id)!.x;
    expect(at('Monkey')).toBe(at('Throne'));
    // Nothing is under it, so it flies where it was wanted.
    expect(at('Bird')).toBeLessThan(at('Throne'));
    expect(scene.clips.find((c) => c.type === 'action')).toMatchObject({ toX: at('Throne'), toY: 475 });
  });

  it('lets the last one in the picture leave at the end of the line', () => {
    const people = scripted().story!.script!.characters;
    const other = people.find((c) => c.name !== 'Pip')!.name;
    const leaving = (others: StoryboardReply['scenes'][number]['cast']) => {
      const monologue = setScript(scripted(), (x) => { const me = x.characters.find((c) => c.name === 'Pip')!.id; return { ...x, scenes: x.scenes.map((y) => ({ ...y, lines: y.lines.map((l) => ({ ...l, elementId: me })) })) }; });
      const p = usable(staged(monologue, ({ scenes: [s] }) => {
        s.cast = [{ character: 'Pip', place: 'center', facing: 'right', distance: null, lift: null }, ...others];
        s.actions = [{ character: 'Pip', action: 'walkTo', line: 1, delay: 0.1, seconds: 1, to: 'off right', facing: null, distance: null, lift: null }];
      }));
      const [scene] = p.scenes;
      const walk = scene.clips.find((c): c is ClipOf<'action'> => c.type === 'action')!;
      const line = scene.clips.find((c): c is ClipOf<'dialogue'> => c.type === 'dialogue')!;
      return { at: walk.start.at, over: walk.start.at + walk.duration, said: estimateSpeech(line.versions.en!.text) };
    };
    const alone = leaving([]);
    expect(alone.at).toBeGreaterThan(0.1);
    expect(alone.over).toBeCloseTo(alone.said, 1);
    // With somebody else still there to look at, the director's timing stays.
    expect(leaving([{ character: other, place: 'left', facing: 'right', distance: null, lift: null }]).at).toBe(0.1);
  });

  it('leaves room in a wide shot for what stands beside somebody', () => {
    const item = { id: 'throne', kind: 'thing' as const, name: 'Throne', about: 'Gold', height: 0.95, scenes: [] };
    const start = setScript(scripted(storyProject({ ...OPTIONS, shape: 'vertical' })), (s) => ({ ...s, items: [item] }));
    for (const place of ['left', 'far left'] as const) {
      const p = usable(staged(start, ({ scenes: [s] }) => {
        s.cast = [{ character: 'Pip', place, facing: 'right', distance: null, lift: null }];
        s.actions = [];
        s.shows = [{ item: 'Throne', line: 0, delay: 0, until: null, enter: 'none', exit: 'none', place: 'right', facing: null, lift: null, size: null, front: null, position: null, motion: null }];
        s.moves = [];
      }));
      const { camera, elements, characters } = evaluate(p, 0);
      const [left, right] = [camera.x - wideWidth('vertical') / 2, camera.x + wideWidth('vertical') / 2];
      const throne = elements.find((e) => e.kind === 'thing') as ThingPose;
      expect(throne.x - characters[0].x).toBeGreaterThan(110);
      expect(throne.x + throne.width / 2).toBeLessThanOrEqual(right + 1);
      expect(characters[0].x - 100).toBeGreaterThanOrEqual(left);
    }
  });

  it('knows a script that came out too short', () => {
    const { script } = scripted().story!;
    const seconds = scriptSeconds(script!);
    expect([seconds * 1.5, seconds, seconds / 1.5].map((s) => lengthGap(script!, s))).toEqual(['short', null, 'long']);
  });

  it('keeps a painting whose place is described otherwise since, and says so', () => {
    let p = staged();
    const { placeId } = p.scenes[0];
    p = setPainting(p, placeId, { id: 'pic', kind: 'image', file: 'pic.png', name: 'pic', width: 100, height: 100 });
    const inScript = describeElement(p, placeId, { about: 'A cave full of bats' });
    const again = usable(staged(inScript));
    expect(findElement(again, placeId)).toMatchObject({ about: 'A cave full of bats', base: { assetId: 'pic' } });
    expect(findElement(again, placeId)).not.toHaveProperty('rough');
    const changed = staged(setScript(p, (s) => describePlace(s, s.scenes[0].id, 'A windy hill')));
    expect(findElement(changed, placeId)).toMatchObject({ about: 'A windy hill', base: { assetId: 'pic' }, rough: expect.any(String) });
  });

  it('puts people where the director wants them, near or far, high or low', () => {
    const p = usable(staged(scripted(), ({ scenes: [s] }) => {
      s.cast = [{ character: 'Pip', place: 'left', facing: 'right', distance: 'far', lift: 1 }];
      s.actions = [
        { character: 'Pip', action: 'walkTo', line: 1, delay: 0, seconds: 0.5, to: null, facing: null, distance: 'usual', lift: 0 },
        { character: 'Pip', action: 'walkTo', line: 1, delay: 4, seconds: 3, to: 'center', facing: null, distance: null, lift: null },
      ];
    }));
    const [scene] = p.scenes;
    expect(scene.placed[0]).toMatchObject({ y: 500, depth: 0.65 });
    const [down, across] = scene.clips.filter((c): c is ClipOf<'action'> => c.type === 'action');
    expect(down).toMatchObject({ toY: 0, toDepth: 0 });
    expect(down).not.toHaveProperty('toX');
    // Far to go in half a second.
    expect(down.duration).toBeGreaterThan(2);
    expect(across).toHaveProperty('toX');
    expect(across).not.toHaveProperty('toDepth');
  });

  it('moves a piece of the place there, instead of putting a second one in the scene', () => {
    const start = setScript(scripted(), (s) => {
      const place = { id: 'sky', name: 'Sky', about: 'A wide sky', way: 'pieces' as const, why: '', pieces: [{ id: 'cloud', name: 'Cloud', about: 'White', height: 0.5 }] };
      return { ...s, places: [place], scenes: s.scenes.map((x) => ({ ...x, placeId: 'sky', place: place.about })) };
    });
    const change = (r: StoryboardReply) => { r.scenes[0].moves = [{ item: 'cloud', line: 0, delay: 0, seconds: 5, to: 'far right', lift: 1, size: null }]; r.scenes.slice(1).forEach((s) => { s.moves = []; }); };
    const p = usable(staged(start, change));
    const movesIn = (x: Project) => x.scenes.flatMap((s) => s.clips.filter((c) => c.type === 'move'));
    const piece = p.elements.flatMap((e) => (e.kind === 'place' && e.id === 'sky' ? e.pieces : []))[0];
    expect(movesIn(p)).toMatchObject([{ elementId: 'sky', pieceId: piece.id, toY: 500 }]);
    expect(p.scenes[0].placed.some((c) => c.elementId === 'cloud')).toBe(false);
    // Directing it again does not move it twice.
    expect(movesIn(staged(p, change))).toHaveLength(1);
  });

  it('survives directions that make little sense', () => {
    const p = usable(staged(scripted(), ({ scenes: [s] }) => {
      s.cast = [{ character: 'Ghost', place: 'left', facing: 'left', distance: null, lift: null }, { character: 'PIP', place: 'center', facing: 'left', distance: null, lift: null }];
      s.lines = [{ line: 99, pause: -4, expression: 'sad', shot: 'close', shotOn: 'Ghost', sees: '' }, { line: 1, pause: 9999, expression: 'sad', shot: 'close', shotOn: 'Ghost', sees: '' }];
      s.actions = [
        { character: 'Ghost', action: 'wave', line: 1, delay: 0, seconds: 1, to: null, facing: null, distance: null, lift: null },
        { character: 'Pip', action: 'walkTo', line: 1, delay: 0, seconds: 1, to: null, facing: null, distance: null, lift: null },
        { character: 'Pip', action: 'walkTo', line: 42, delay: -3, seconds: 0.01, to: 'far right', facing: null, distance: null, lift: null },
      ];
      s.reactions = [];
    }));
    const [scene] = p.scenes;
    expect(scene.placed).toHaveLength(2);
    // Both ended up in the middle, so they were moved apart.
    expect(Math.abs(scene.placed[0].x - scene.placed[1].x)).toBeGreaterThan(100);
    const actions = scene.clips.filter((c) => c.type === 'action');
    expect(actions).toHaveLength(1);
    expect(actions[0].duration).toBeGreaterThan(0.5);
  });

  it('keeps voices, looks and paintings that still fit when staged again', () => {
    let p = staged();
    const { clip } = allLines(p)[0];
    p = voiced(p, clip.id);
    p = setPainting(p, p.scenes[0].placeId, { ...sound('pic'), kind: 'image', width: 9, height: 16 });
    p = updateElement(p, p.elements[0].id, 'character', (c) => ({ ...c, voice: { connection: 'x', model: 'y' }, look: { ...c.look, top: '#123456' } }));
    p = setLineText(p, p.scenes[0].id, allLines(p)[1].clip.id, 'Changed in the timeline.');
    const again = usable(staged(p));
    expect(allLines(again)[0].clip.versions.en.take).toBeDefined();
    expect(allLines(again)[1].clip.versions.en.text).toBe('Changed in the timeline.');
    expect(findElement(again, again.scenes[0].placeId)).toMatchObject({ base: { kind: 'image' } });
    expect(again.elements[0]).toMatchObject({ voice: { model: 'y' }, look: { top: '#123456' } });
    // A rewritten line keeps its old recording, marked as out of date.
    const rewritten = staged(setScript(p, (s) => ({ ...s, scenes: s.scenes.map((x) => ({ ...x, lines: x.lines.map((l) => ({ ...l, text: `${l.text}!` })) })) })));
    expect(linesToVoice(rewritten)).toHaveLength(allLines(rewritten).length);
  });
});

describe('Ask AI about a scene', () => {
  const p = starterProject(OPTIONS);
  const [scene] = p.scenes;

  it('changes nothing when AI returns the scene as it was', () => {
    const [after] = applyScene(p, scene.id, describeScene(p, scene)).scenes;
    expect(layoutProject({ ...p, scenes: [after] }).scenes[0].clips).toEqual(layoutProject({ ...p, scenes: [scene] }).scenes[0].clips);
  });

  it('keeps sounds, camera places and other languages, and ties new clips to lines', () => {
    let q = updateScene(p, scene.id, (s) => ({
      ...s, clips: [...s.clips, { id: 'bang', type: 'sound', assetId: 'x', volume: 1, duration: 1, start: { at: 0.5, line: 'guess' } },
        { id: 'fixed', type: 'camera', shot: 'wide', x: 777, duration: 1, ease: 0, start: { at: 9 } }],
    }));
    q = applyTranslation(addLanguage(q, 'fr'), 'fr', [{ id: 'hello', source: 'Mia! You will never guess what I just built.', text: 'Mia !' }]);
    const reply = describeScene(q, q.scenes[0]);
    const blank = { character: null, text: null, action: null, toX: null, toY: null, toDepth: null, toSize: null, enter: null, exit: null, until: null, facing: null, expression: null, shot: null, ease: null, anchor: null, edge: null, duration: null };
    reply.clips = reply.clips.filter((c) => c.id !== 'guess' && c.anchor !== 'guess').map((c) => (c.id === 'hello' ? { ...c, text: 'New words' } : c));
    reply.clips.push(
      { ...blank, id: 'n1', type: 'dialogue', character: 'mia', text: 'Really?', at: 0.2, anchor: 'hello', edge: 'end' },
      { ...blank, id: 'n2', type: 'camera', character: 'Mia', shot: 'close', at: 0, anchor: 'n1', edge: 'start', duration: 2 },
      { ...blank, id: 'n3', type: 'action', character: 'Nobody', action: 'wave', at: 0, duration: 2 },
    );
    const after = usable(applyScene(q, scene.id, reply)).scenes[0];
    const find = (id: string) => after.clips.find((c) => c.id === id);
    expect(find('hello')).toMatchObject({ versions: { en: { text: 'New words' }, fr: { text: 'Mia !' } } });
    expect(find('fixed')).toMatchObject({ x: 777 });
    expect(find('bang')!.start.line).toBeUndefined();
    expect(find('bang')!.start.at).toBeGreaterThan(5);
    const added = after.clips.find((c): c is ClipOf<'dialogue'> => c.type === 'dialogue' && c.versions.en?.text === 'Really?')!;
    expect(added.id).not.toBe('n1');
    expect(after.clips.find((c) => c.type === 'camera' && c.shot === 'close')!.start.line).toBe(added.id);
    expect(after.clips.some((c) => c.type === 'action' && c.action === 'wave' && c.id !== 'max-wave')).toBe(false);
  });

  it('untangles lines that wait for each other', () => {
    const reply = describeScene(p, scene);
    reply.clips = reply.clips.map((c) => (c.id === 'hello' ? { ...c, anchor: 'guess', edge: 'end' } : c));
    const { clips } = usable(applyScene(p, scene.id, reply)).scenes[0];
    expect(clips.filter((c) => c.type === 'dialogue' && c.start.line !== undefined)).toHaveLength(1);
  });
});

describe('languages', () => {
  it('finds lines to translate, and again when the original changes', () => {
    let p = showLanguage(addLanguage(starterProject(OPTIONS), 'fr'), 'fr');
    const waiting = linesToTranslate(p, 'fr');
    expect(waiting).toHaveLength(4);
    expect(linesToVoice(p)).toHaveLength(0);
    p = applyTranslation(p, 'fr', waiting.map(({ clip }) => ({ id: clip.id, source: clip.versions.en.text, text: `FR ${clip.id}` })));
    expect(linesToTranslate(p, 'fr')).toHaveLength(0);
    expect(linesToVoice(p)).toHaveLength(4);
    p = setLineText(showLanguage(p, 'en'), p.scenes[0].id, 'hello', 'Other words');
    expect(linesToTranslate(p, 'fr').map((l) => l.clip.id)).toEqual(['hello']);
    // Correcting a translation by hand is not a reason to translate it again.
    p = setLineText(showLanguage(p, 'fr'), p.scenes[0].id, 'guess', 'Mieux');
    expect(linesToTranslate(p, 'fr')).toHaveLength(1);
    usable(p);
    const without = usable(removeLanguage(p, 'fr'));
    expect(without).toMatchObject({ languages: ['en'], activeLanguage: 'en' });
    expect(allLines(without).some((l) => 'fr' in l.clip.versions)).toBe(false);
    expect(removeLanguage(p, 'en')).toBe(p);
  });
});

describe('backgrounds and what is missing', () => {
  it('paints a shared place once', () => {
    let p = staged();
    p = updateScene(p, p.scenes[1].id, (s) => ({ ...s, placeId: p.scenes[0].placeId }));
    expect(placesOf(p)).toHaveLength(1);
    expect(missingItems(p)).toHaveLength(8);
    const { place } = placesOf(p)[0];
    p = setPainting(p, place.id, { ...sound('pic'), kind: 'image', width: 9, height: 16 });
    expect(placesOf(p).every((x) => x.painted)).toBe(true);
    expect(elementsOf(p, 'place')).toHaveLength(2);
    expect(missingItems(p).every((i) => i.kind === 'voice')).toBe(true);
  });
});

describe('mouths', () => {
  const p = voiced(starterProject(OPTIONS), 'hello');
  const scene = p.scenes[0].id;
  const mouth = (q: Project) => (q.scenes[0].clips.find((c) => c.id === 'hello') as ClipOf<'dialogue'>).versions.en.take!.mouth;

  it('changes, splits and moves shapes within their neighbours', () => {
    expect(mouth(editMouth(p, scene, 'hello', shapeAt(0.7, 'F')))[1]).toEqual({ t: 0.5, shape: 'F' });
    const split = editMouth(p, scene, 'hello', splitMouth(0.75));
    expect(mouth(split).map((m) => m.t)).toEqual([0, 0.5, 0.75, 1]);
    expect(editMouth(p, scene, 'hello', splitMouth(0.51))).toBe(p);
    expect(mouth(editMouth(p, scene, 'hello', moveMouth(1, 5)))[1].t).toBeCloseTo(0.97);
    expect(mouth(editMouth(p, scene, 'hello', moveMouth(1, -5)))[1].t).toBeCloseTo(0.03);
  });

  it('shows them at the right moment', () => {
    const start = layoutProject(p).scenes[0].clips.find((c) => c.clip.id === 'hello')!.start;
    expect(evaluate(p, start + 0.7).characters[0].face.mouth).toBe('D');
    expect(evaluate(p, start + 1.2).characters[0].face.mouth).toBe('B');
  });

  it('follows loudness without lip-sync, and leaves out silence at the end', () => {
    const rate = 1000;
    const samples = Float32Array.from({ length: 3000 }, (_, i) => (i >= 500 && i < 1500 ? Math.sin(i) * (i < 1000 ? 0.9 : 0.3) : 0));
    const cues = mouthFromLoudness(samples, rate);
    const at = (t: number) => cues.findLast((c) => c.t <= t)!.shape;
    expect([at(0.2), at(0.7), at(1.2), at(2)]).toEqual(['X', 'D', 'C', 'X']);
    expect(speechEnd(samples, rate)).toBeCloseTo(1.64, 1);
    expect(wavOf(samples, rate).length).toBe(44 + 6000);
  });
});
