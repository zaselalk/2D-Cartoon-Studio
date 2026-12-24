/** What makes a cartoon worth watching without sound, and pleasant with it. */
import { describe, expect, it } from 'vitest';
import type { ItemsReply, ScriptReply, ShowingReply, StoryboardReply } from '../src/ai/replies';
import { demoStory } from '../server/providers/demoStory';
import { captionAt, captionParts, splitCaption } from '../src/document/captions';
import { layoutProject } from '../src/document/layout';
import { readyFindings } from '../src/document/ready';
import { type Project, projectSchema, SHAPE_KEYS } from '../src/document/schema';
import { applyItems, applyScript, applyShowing, applyStoryboard, bareLines, describeForShowing, plainScript, unseenItems } from '../src/document/storyboard';
import { blankProject, starterProject, storyProject, syncTestProject } from '../src/document/templates';
import { GROUND } from '../src/elements/world';
import { evaluate } from '../src/evaluate';
import { joinSpans, limitPeaks, strength, voiceGain } from '../src/loudness';
import { formatOf } from '../src/project';

const squash = (text: string) => text.replace(/\s+/g, '');
const LINES = {
  English: 'Did you know that fifteen hundred years ago, a king built his palace on top of this rock? He did!',
  Sinhala: 'කාශ්‍යප රජතුමා මෙම විශාල පර්වතය මත තම මාලිගාව ඉදිකළේ වසර එක්දහස් පන්සියයකට පෙරයි.',
  Tamil: 'ஆயிரத்து ஐநூறு ஆண்டுகளுக்கு முன்பு, ஒரு மன்னர் இந்த பாறையின் மேல் தனது அரண்மனையைக் கட்டினார்.',
  Japanese: '千五百年前、王様はこの大きな岩の上に宮殿を建てました。すごいでしょう？',
};

describe('captions', () => {
  it.each(Object.entries(LINES))('splits %s without losing anything', (_, text) => {
    const parts = splitCaption(text);
    expect(parts.length).toBeGreaterThan(1);
    expect(squash(parts.join(''))).toBe(squash(text));
    for (const part of parts) expect(part.split(' ').length).toBeLessThanOrEqual(5);
  });

  it('takes a breath where the sentence does, and leaves no word alone', () => {
    expect(splitCaption(LINES.English)).toEqual(['Did you know that', 'fifteen hundred years ago,', 'a king built his palace', 'on top of this rock?', 'He did!']);
    expect(splitCaption('No.')).toEqual(['No.']);
    expect(splitCaption('  ')).toEqual([]);
  });

  it('changes words in the pauses of the voice', () => {
    const text = 'One two three four. Five six seven eight.';
    const mouth = [{ t: 0, shape: 'X' as const }, { t: 0.3, shape: 'D' as const }, { t: 1.2, shape: 'X' as const }, { t: 1.8, shape: 'B' as const }, { t: 3.6, shape: 'X' as const }];
    const parts = captionParts({ text, take: { assetId: 'a', text, duration: 4, mouth } }, 4);
    expect(parts.map((x) => x.start)).toEqual([0, 1.8]);
  });

  it('goes by the letters without a voice', () => {
    const starts = captionParts({ text: LINES.English }, 6).map((x) => x.start);
    expect(starts[0]).toBe(0);
    starts.forEach((s, i) => expect(s).toBeGreaterThan(starts[i - 1] ?? -1));
    expect(starts.at(-1)).toBeLessThan(6);
  });

  it('are written while someone speaks, and only when wanted', () => {
    const p = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
    const [{ clips, start }] = layoutProject(p).scenes;
    const line = clips.find((c) => c.clip.type === 'dialogue')!;
    expect(evaluate(p, start + line.start + 0.3).caption?.text).toBe('Mia!');
    expect(captionAt(p, clips, line.start - 0.1)).toBeNull();
    for (const captions of ['off', undefined] as const) expect(evaluate({ ...p, captions }, start + line.start + 0.3).caption).toBeNull();
  });
});

describe('new cartoons', () => {
  it('write captions in Shorts only, and even out the sound', () => {
    for (const make of [starterProject, blankProject, storyProject]) {
      expect(make({ name: 'T', shape: 'vertical', resolution: 1080 })).toMatchObject({ captions: 'outline', evenSound: true });
      expect(make({ name: 'T', shape: 'widescreen', resolution: 1080 }).captions).toBeUndefined();
    }
    expect(syncTestProject('vertical', 1080)).toMatchObject({ captions: 'off', evenSound: false });
  });

  it('are what older ones are offered to become, once', () => {
    const p = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
    const { captions: _, ...old } = p;
    const finding = readyFindings(old).find((f) => f.id === 'captions')!;
    expect(finding.fix!.change(old).captions).toBe('outline');
    expect(readyFindings({ ...old, captions: 'off' }).some((f) => f.id === 'captions')).toBe(false);
  });
});

describe('the full shot', () => {
  const camera = (shape: Project['shape'], one = false) => {
    const p = blankProject({ name: 'T', shape, resolution: 1080 });
    const q: Project = { ...p, scenes: [{ ...p.scenes[0], clips: [{ id: 'c', type: 'camera', shot: 'full', ...(one ? { target: p.elements[0].id } : {}), start: { at: 0 }, duration: 1, ease: 0 }] }] };
    const { camera: seen, characters } = evaluate(q, 1);
    return { ...seen, format: formatOf(q), people: characters };
  };
  it('shows a person from head to feet, much larger than a wide shot', () => {
    const { y, zoom, format } = camera('vertical', true);
    expect((510 * zoom) / format.viewHeight).toBeCloseTo(0.6, 1);
    const down = (worldY: number) => ((worldY - y) * zoom) / format.viewHeight + 0.5;
    expect(down(GROUND)).toBeCloseTo(0.75);
    expect(down(GROUND - 510)).toBeGreaterThan(0.1);
  });
  it.each(SHAPE_KEYS)('fits everyone in %s', (shape) => {
    const { x, zoom, format, people } = camera(shape);
    for (const c of people) expect(Math.abs(c.x - x) + 90).toBeLessThan(format.viewWidth / zoom / 2);
  });
});

describe('only told, not shown', () => {
  const story = (topic: string) => {
    const p = applyScript(storyProject({ name: 'T', shape: 'vertical', resolution: 1080 }), demoStory('script', { topic, facts: [] }) as ScriptReply, 'en');
    const script = p.story!.script!;
    const reply = demoStory('storyboard', { ...plainScript(script), shape: p.shape }) as StoryboardReply;
    // A director who only thinks of faces.
    reply.scenes.forEach((s) => { s.actions = []; s.shows = []; s.moves = []; });
    return applyStoryboard(p, reply);
  };
  it.each(['A robot', 'History of Sigiriya'])('finds the lines of "%s" and gives each something to see', (topic) => {
    const p = story(topic);
    const bare = bareLines(p);
    expect(bare.length).toBeGreaterThan(2);
    const input = describeForShowing(p);
    expect(input.scenes.flatMap((s) => s.lines).filter((l) => l.bare)).toHaveLength(bare.length);
    const shown = applyShowing(p, demoStory('showing', input) as ShowingReply);
    expect(projectSchema.safeParse(shown).error).toBeUndefined();
    expect(bareLines(shown)).toEqual([]);
    // Nothing that was there is lost, and what is new belongs to the script.
    shown.scenes.forEach((s, i) => expect(s.clips.length).toBeGreaterThanOrEqual(p.scenes[i].clips.length));
    const items = shown.story!.script!.items!;
    for (const e of shown.elements.filter((x) => !p.elements.some((y) => y.id === x.id))) expect(items.map((x) => x.id)).toContain(e.id);
  });

  it('forgives a director who shows what there is not', () => {
    const p = story('A robot');
    const empty: ShowingReply = { items: [], lines: [{ scene: 9, line: 1, sees: 'x' }], shows: [], moves: [], actions: [{ scene: 1, line: 1, character: 'Ghost', action: 'wave', delay: 0, seconds: 1 }] };
    expect(applyShowing(p, empty).scenes).toEqual(p.scenes);
  });

  it('does not hide what stands in a scene all the time', () => {
    let p = story('A robot');
    p = applyItems(p, demoStory('items', plainScript(p.story!.script!)) as ItemsReply);
    const [item] = p.story!.script!.items!;
    const show = { scene: 1, item: item.name, line: 0, delay: 0, until: null, enter: 'none', exit: 'none', place: 'right', facing: null, lift: null, size: null, front: null, motion: null, position: null } as const;
    const there = applyShowing(p, { items: [], lines: [], moves: [], actions: [], shows: [show] });
    expect(unseenItems(there).some((x) => x.id === item.id)).toBe(false);
    const again = applyShowing(there, { items: [], lines: [], moves: [], actions: [], shows: [{ ...show, line: 2, enter: 'pop' }] });
    expect(again.scenes).toEqual(there.scenes);
  });
});

describe('sound', () => {
  const tone = (length: number, volume: (i: number) => number) => Float32Array.from({ length }, (_, i) => Math.sin(i / 7) * volume(i));
  it('brings a quiet and a loud voice to the same strength, whatever their pauses', () => {
    const quiet = tone(96000, (i) => (i % 30000 < 9000 ? 0 : 0.05));
    const loud = tone(48000, () => 0.7);
    expect(strength([quiet]) * voiceGain([quiet])).toBeCloseTo(strength([loud]) * voiceGain([loud]), 3);
    expect(voiceGain([new Float32Array(4800)])).toBe(1);
  });
  it('keeps peaks down without touching what is quiet', () => {
    const data = tone(48000, (i) => (i > 20000 && i < 22000 ? 1.8 : 0.4));
    const before = data.slice();
    limitPeaks([data]);
    expect(Math.max(...data.map(Math.abs))).toBeLessThanOrEqual(0.8901);
    expect(data.slice(0, 15000)).toEqual(before.slice(0, 15000));
    const calm = tone(4800, () => 0.5);
    const same = calm.slice();
    limitPeaks([calm]);
    expect(calm).toEqual(same);
  });
  it('does not pump between lines that follow each other', () =>
    expect(joinSpans([[5, 7], [1, 2], [2.4, 4]], 1.2)).toEqual([[1, 7]]));
});
