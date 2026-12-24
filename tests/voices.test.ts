import { describe, expect, it } from 'vitest';
import { STUDIO_VOICES } from '../server/providers/google';
import { demoStory } from '../server/providers/demoStory';
import type { ScriptReply } from '../src/ai/replies';
import { sampleKey, sampleOf, sampleWords } from '../src/ai/samples';
import { suggestVoices, suitsLanguage, voiceFacts } from '../src/ai/voices';
import { setSounds } from '../src/document/edit';
import { projectSchema } from '../src/document/schema';
import { applyScript, applyStoryboard, plainScript } from '../src/document/storyboard';
import { storyProject } from '../src/document/templates';
import { elementsOf, findElement } from '../src/elements';

const voices = [
  { id: 'Ada', gender: 'female', note: 'Warm' }, { id: 'Bea', gender: 'female', note: 'Excitable' },
  { id: 'Carl', gender: 'male', note: 'Gravelly' }, { id: 'Dan', gender: 'male', note: 'Soft' }, { id: 'X9' },
] as const;
const pick = (speakers: Parameters<typeof suggestVoices>[0], from = [...voices] as Parameters<typeof suggestVoices>[1], language = 'en') =>
  Object.fromEntries([...suggestVoices(speakers, from, language)].map(([id, idea]) => [id, idea.voice.id]));

describe('choosing voices', () => {
  it('goes by how someone should sound, and gives nobody the voice of another', () => {
    expect(pick([
      { id: 'girl', sounds: { gender: 'female', tone: 'young, excited' } }, { id: 'king', sounds: { gender: 'male', tone: 'deep, old' } },
      { id: 'friend', sounds: { gender: 'female', tone: 'excited' } }, { id: 'anyone', sounds: { tone: 'gentle' } },
    ])).toEqual({ girl: 'Bea', king: 'Carl', friend: 'Ada', anyone: 'Dan' });
  });

  it('says why in a few words', () => {
    const why = (tone: string) => suggestVoices([{ id: 'a', sounds: { gender: 'female', tone } }, { id: 'b' }], [...voices], 'en').get('a')!.why;
    expect(why('warm')).toBe('Suits “warm”, nobody else has it');
    expect(why('energetic')).toBe('Suits “energetic”, nobody else has it');
  });

  it('shares voices only when there are too few, and rather takes one it knows nothing about than the wrong one', () => {
    expect(pick([{ id: 'a' }, { id: 'b' }], [{ id: 'only' }])).toEqual({ a: 'only', b: 'only' });
    expect(pick([{ id: 'a', sounds: { gender: 'female' } }], [{ id: 'm', gender: 'male' }, { id: 'u' }])).toEqual({ a: 'u' });
    expect(pick([{ id: 'a' }], [])).toEqual({});
  });

  it('keeps to voices for the language, unless there are none', () => {
    const list = [{ id: 'gb', language: 'en-GB' }, { id: 'ta', language: 'ta' }];
    expect(pick([{ id: 'a' }], list, 'ta-LK')).toEqual({ a: 'ta' });
    expect(pick([{ id: 'a' }], list, 'si')).toEqual({ a: 'gb' });
    expect(suitsLanguage({ id: 'x' }, 'si')).toBe(true);
  });

  it('does not guess what a service leaves out', () => {
    expect(voiceFacts({ id: 'Sarah' })).toBe('Not known if female or male');
    expect(voiceFacts({ id: 'x', gender: 'male', note: 'Calm', accent: 'Scottish', language: 'en-GB' })).toMatch(/^Male · Calm · Scottish · /);
  });

  it('has both kinds among the studio voices, as Google lists them', () => {
    expect(STUDIO_VOICES.filter((v) => v.gender === 'female')).toHaveLength(14);
    expect(STUDIO_VOICES.filter((v) => v.gender === 'male')).toHaveLength(16);
  });
});

describe('how someone sounds', () => {
  const p = applyScript(storyProject({ name: 'Untitled cartoon', shape: 'vertical', resolution: 1080 }), demoStory('script', { topic: 'A robot', facts: [] }) as ScriptReply, 'en');
  const script = p.story!.script!;
  const [pip] = script.characters;

  it('goes from the script to the character, and stays when it is planned again', () => {
    expect(pip.sounds).toEqual({ gender: 'female', tone: 'young, excited' });
    const plan = (x: typeof p) => applyStoryboard(x, demoStory('storyboard', { ...plainScript(x.story!.script!), shape: x.shape }) as Parameters<typeof applyStoryboard>[1]);
    const changed = setSounds(plan(p), pip.id, { gender: 'male', tone: 'grumpy' });
    expect(findElement(plan(changed), pip.id)).toMatchObject({ sounds: { gender: 'male', tone: 'grumpy' } });
    expect(plainScript(changed.story!.script!).characters[0]).toMatchObject({ voice: 'male, grumpy' });
    expect(projectSchema.safeParse(changed).success).toBe(true);
  });

  it('can be left open again', () => {
    const none = setSounds({ ...p, elements: [{ id: pip.id, kind: 'character', name: 'Pip', look: pip.look }] }, pip.id, {});
    expect(elementsOf(none, 'character')[0].sounds).toBeUndefined();
    expect(none.story!.script!.characters[0].sounds).toBeUndefined();
  });
});

describe('samples', () => {
  it('are the same for a service wherever it is set up, but not for an address of your own', () => {
    const choice = { connection: 'x', model: 'm', voice: 'v' };
    const key = (id: string, provider: string) => sampleKey(sampleOf({ id, provider }, choice, 'en'));
    expect(key('a', 'openrouter')).toBe(key('b', 'openrouter'));
    expect(key('a', 'openai-compatible')).not.toBe(key('b', 'openai-compatible'));
  });

  it('are spoken in the language of the cartoon', () => {
    expect(sampleWords('si')).toMatch(/[\u0D80-\u0DFF]/);
    expect(sampleWords('xx')).toBe(sampleWords('en'));
  });
});
