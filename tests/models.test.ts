import { INPUT_MARK } from '../server/ask';
import { newDrawing } from '../src/document/drawing';
import { describe, expect, it } from 'vitest';
import { demo } from '../server/providers/demo';
import { knownGoogle } from '../server/providers/knownModels';
import { needsModel } from '../src/ai/ChooseModel';
import { demoChoice, chooseModels, choiceFor, withOwnModels } from '../src/ai/choices';
import { artOf, needsLeft, needsOf, type Needs, stateOf, suggestedArt } from '../src/ai/needs';
import { type Aim, costOf, fitOf, suggest, type Suggestion, inShort, isNeeded, rank, skillOf, starsOf } from '../src/ai/suggest';
import type { AiState, ConnectionInfo, ModelInfo } from '../src/ai/types';
import { AI_JOBS, type AiJob, type ElementKind, type ElementOf, projectSchema } from '../src/document/schema';
import { blankProject, makeElement as makeIn, starterProject, storyProject } from '../src/document/templates';

const service: ConnectionInfo = { id: 'c1', provider: 'openrouter', label: 'Service', config: {}, keys: {} } as unknown as ConnectionInfo;
const standIn = { ...service, id: 'demo', label: 'Demo', builtIn: true } as ConnectionInfo;
const makeElement = <K extends ElementKind>(kind: K, name: string) => makeIn(kind, name, 'en') as ElementOf<K>;
const options = { name: 'Film', shape: 'vertical', resolution: 1080 } as const;
const needs: Needs = { lines: 6, letters: 360, spoken: 30, speakers: 2, scenes: 2, languages: ['en'], places: 2, things: 2, drawn: 1, painted: 1, shape: '9:16' };
const model = (id: string, more: Partial<ModelInfo> = {}): ModelInfo => ({ id, name: id, ...more });
const pick = (job: AiJob, models: ModelInfo[], aim: Aim = 'value', n = needs) => suggest(job, n, models.map((m) => ({ connection: service, model: m })), aim);
const picked = (...args: Parameters<typeof pick>) => { const s = pick(...args); return typeof s === 'string' ? s : s.choice.model; };
const rate = (perToken: number) => ({ input: perToken, output: perToken });

describe('what a cartoon needs', () => {
  it('reads the script until there are scenes', () => {
    const p = storyProject(options);
    const [a, b] = [makeElement('character', 'Ann'), makeElement('narrator', 'Nora')];
    const line = (elementId: string, text: string) => ({ id: text, elementId, text });
    const script = { title: 'T', characters: [], scenes: [
      { id: '1', title: 'One', place: 'A beach', action: '', lines: [line(a.id, 'Hello there'), line(b.id, 'Once upon a time'), line(a.id, ' ')] },
      { id: '2', title: 'Two', place: 'A beach ', action: '', lines: [line(a.id, 'Bye')] },
    ] };
    const withScript = { ...p, elements: [...p.elements, a, b], story: { ...p.story!, step: 'models', script } } as unknown as typeof p;
    expect(needsOf(withScript)).toMatchObject({ lines: 3, speakers: 2, scenes: 2, places: 1, letters: 30, languages: ['en'], shape: '9:16' });
  });

  it('reads the scenes of a finished cartoon', () => {
    const n = needsOf(starterProject(options));
    expect(n.scenes).toBe(2);
    expect(n.lines).toBeGreaterThan(0);
    expect(n.speakers).toBe(2);
  });

  it('counts things by how they are to be made, and not those that have a picture', () => {
    const p = blankProject(options);
    const thing = (name: string, more: Partial<ElementOf<'thing'>> = {}) => ({ ...makeElement('thing', name), ...more });
    const things = [thing('Red ball'), thing('Ancient statue'), thing('Kite', { art: 'painted' }), thing('Mine', { assetId: 'x' })];
    expect(needsOf({ ...p, elements: [...p.elements, ...things, makeElement('picture', 'Frescoes')] })).toMatchObject({ drawn: 1, painted: 3 });
  });

  it('suggests shapes for simple things and paint for detailed ones, unless told otherwise', () => {
    const thing = { ...makeElement('thing', 'Sports car'), about: 'A shiny yellow car' };
    expect(suggestedArt(thing).art).toBe('drawn');
    expect(suggestedArt({ name: 'Throne', about: 'ornate, with carved lions' })).toEqual({ art: 'painted', why: expect.stringContaining('ornate') });
    expect(artOf(blankProject(options), { ...thing, art: 'painted' })).toBe('painted');
  });
});

describe('suggestions', () => {
  it('never suggests a model known not to be able to do the job', () => {
    const best = { thinking: 90, picture: 1500, voice: 1500, svg: 1500 };
    const cases: [AiJob, Partial<ModelInfo>, Partial<Needs>?][] = [
      ['writer', { structured: false }], ['drawer', { structured: false }], ['director', { context: 4000 }], ['writer', { ends: '2020-01-01' }],
      ['voice', { languages: ['en'] }, { languages: ['en', 'si'] }], ['voice', { voices: [{ id: 'a' }] as never }], ['background', { shapes: ['1:1'] }],
    ];
    for (const [job, lack, more] of cases) {
      const n = { ...needs, ...more };
      const poor = model('poor', { scores: best, rates: { ...rate(0), picture: 0, second: 0 }, ...lack });
      for (const aim of ['value', 'quality', 'cost'] as Aim[]) {
        expect(picked(job, [poor, model('plain', { rates: { ...rate(1e-6), picture: 1, second: 1 } })], aim, n), `${job} ${aim}`).toBe('plain');
      }
      expect(pick(job, [poor], 'value', n)).toMatch(/^No model from your services/);
    }
  });

  it('says what is not known instead of counting it as an ability', () => {
    const unknown = model('unknown');
    expect(fitOf('illustrator', needs, unknown)).toMatchObject({ good: [], beware: [expect.stringMatching(/not known/)], wishes: 0 });
    expect(fitOf('background', needs, unknown).good).toEqual([]);
    const spoken = fitOf('voice', { ...needs, languages: ['en', 'si'] }, unknown);
    expect(spoken.good).toEqual([]);
    expect(spoken.beware.join()).toMatch(/not listed.*Sinhala/);
    expect(fitOf('voice', { ...needs, languages: ['en', 'si'] }, model('x', { languages: ['en-US', 'si-LK'] })).good).toContain('Speaks English and Sinhala');
  });

  it('follows the aim', () => {
    const models = [
      model('top', { scores: { thinking: 60 }, rates: rate(10e-6) }), model('near', { scores: { thinking: 55 }, rates: rate(2e-6) }),
      model('fair', { scores: { thinking: 35 }, rates: rate(1e-7) }), model('weak', { scores: { thinking: 10 }, rates: rate(1e-9) }),
    ];
    expect([picked('writer', models, 'quality'), picked('writer', models, 'value'), picked('writer', models, 'cost')]).toEqual(['top', 'near', 'fair']);
  });

  it('prefers a rated model, and says when one is not rated', () => {
    const cheap = model('cheap', { rates: rate(1e-9) });
    expect(picked('writer', [cheap, model('rated', { scores: { thinking: 40 }, rates: rate(1e-6) })], 'cost')).toBe('rated');
    expect((pick('writer', [cheap, model('dear', { rates: rate(1) })]) as Suggestion)).toMatchObject({ choice: { model: 'cheap' }, beware: [expect.stringMatching(/^Not rated/)] });
    expect(pick('writer', [model('a'), model('b')])).toMatch(/^Nothing is known/);
  });

  it('judges drawing by drawing, not by thinking', () => {
    expect(picked('drawer', [model('thinker', { scores: { thinking: 90 }, rates: rate(1e-9) }), model('artist', { scores: { svg: 1300 }, rates: rate(1e-6) })])).toBe('artist');
  });

  it('prefers see-through pictures for things', () => {
    const scores = { picture: 1300 };
    expect(picked('illustrator', [model('solid', { scores, rates: { picture: 0.01 }, transparent: false }), model('clear', { scores, rates: { picture: 0.05 }, transparent: true })])).toBe('clear');
  });

  it('lists every model, the most promising first and those that cannot do it last', () => {
    const offers = [
      model('weak', { scores: { svg: 900 } }), model('broken', { scores: { svg: 2000 }, structured: false }), model('dear'), model('near', { scores: { svg: 1420 } }),
      model('cheap', { rates: rate(1e-6) }), model('fair', { scores: { svg: 1300 } }), model('top', { scores: { svg: 1500 } }),
    ].map((m) => ({ connection: service, model: m }));
    const ranked = rank('drawer', needs, [...offers, { connection: standIn, model: model('demo') }]);
    expect(ranked.map((c) => [c.offer.model.id, c.level])).toEqual([
      ['top', 'best'], ['near', 'best'], ['fair', 'fair'], ['cheap', 'unrated'], ['dear', 'unrated'], ['weak', 'weak'], ['broken', 'best'],
    ]);
    expect(ranked.at(-1)!.cannot).toHaveLength(1);
    expect(skillOf('drawer', ranked[0])).toBe('among your best for drawing with shapes (1500)');
    expect(rank('drawer', needs, [])).toEqual([]);
  });

  it('gives stars by how close a model comes to the best of them', () => {
    const offers = [model('top', { scores: { svg: 1500 } }), model('near', { scores: { svg: 1450 } }), model('fair', { scores: { svg: 1300 } }), model('weak', { scores: { svg: 200 } }), model('new')]
      .map((m) => ({ connection: service, model: m }));
    expect(offers.map((o) => starsOf('drawer', needs, offers, o.model).stars)).toEqual([5, 4.5, 3.5, 1, null]);
  });

  it('shortens a warning to what is wrong', () => {
    expect(inShort('Its voices are not listed, so you have to type the name of one.')).toBe('Its voices are not listed');
    expect(inShort('Sinhala, Tamil and Hindi is not among its languages.')).toBe('Sinhala, Tamil and Hindi is not among its languages');
  });

  it('knows which jobs are done, and prices only what is left', () => {
    const p = starterProject(options);
    expect((['writer', 'director', 'voice', 'translator'] as const).map((job) => stateOf(p, job))).toEqual(['done', 'done', 'now', 'later']);
    const blank = storyProject(options);
    expect((['writer', 'director', 'voice', 'background'] as const).map((job) => stateOf(blank, job))).toEqual(['now', 'now', 'now', 'now']);
    const all = needsLeft(p, 'voice');
    const spoken = { ...p, scenes: p.scenes.map((s) => ({ ...s, clips: s.clips.map((c) => (c.type !== 'dialogue' ? c
      : { ...c, versions: { ...c.versions, en: { ...c.versions.en, take: { text: c.versions.en.text, assetId: 'a', duration: 1, mouth: [] } } } })) })) } as unknown as typeof p;
    expect(all.letters).toBe(needsOf(p).letters);
    expect([needsLeft(spoken, 'voice').letters, stateOf(spoken, 'voice')]).toEqual([0, 'done']);
  });

  it('counts only jobs that something in the studio uses', () => {
    expect([isNeeded('illustrator', needs), isNeeded('illustrator', { ...needs, painted: 0 })]).toEqual([true, false]);
    expect([isNeeded('researcher', { ...needs, real: true }), isNeeded('researcher', needs)]).toEqual([true, false]);
    expect([isNeeded('drawer', needs), isNeeded('drawer', { ...needs, things: 0, drawn: 0 })]).toEqual([true, false]);
    expect(isNeeded('drawer', { ...needs, things: 0, drawn: 1 })).toBe(true);
  });

  it('does not suggest the demo while a real service is there', () => {
    expect(suggest('writer', needs, [{ connection: standIn, model: model('demo', { rates: rate(0) }) }], 'value')).toMatch(/^None of your services/);
  });

  it('estimates only what has a price', () => {
    expect(costOf('background', needs, model('x', { rates: { picture: 0.04 } }))).toBeCloseTo(0.08);
    expect(costOf('voice', { ...needs, languages: ['en', 'si'] }, model('x', { rates: { character: 0.0001 } }))).toBeCloseTo(0.072);
    // What requests really came to counts more than the list, except for voices, which go by length.
    expect(costOf('background', needs, model('x', { rates: { picture: 0.04 } }), 0.1)).toBeCloseTo(0.2);
    expect(costOf('drawer', { ...needs, drawn: 3 }, model('x'), 0.08)).toBeCloseTo(0.24);
    expect(costOf('voice', needs, model('x', { rates: { character: 0.0001 } }), 5)).toBeCloseTo(0.036);
    expect(costOf('drawer', needs, model('x', { free: true }), 5)).toBe(0);
    expect(costOf('writer', needs, model('x', { rates: { input: 1 } }))).toBeNull();
    for (const job of AI_JOBS) expect(costOf(job, needs, model('x'))).toBeNull();
    expect(costOf('translator', needs, model('x', { rates: rate(1) }))).toBe(0);
  });
});

describe('models of a cartoon', () => {
  const ai = { providers: [], connections: [], jobs: { writer: { connection: 'old', model: 'w' }, voice: { connection: 'old', model: 'v', voice: 'amy' } } } as AiState;

  it('start on the demo and change in one cartoon only', () => {
    const [a, b] = [storyProject(options), storyProject(options)];
    const changed = chooseModels(a, { writer: { connection: 'c1', model: 'x' } });
    expect(choiceFor(changed, 'writer').model).toBe('x');
    expect([choiceFor(a, 'writer').model, choiceFor(b, 'writer').model, choiceFor(changed, 'voice').model]).toEqual(['demo', 'demo', 'demo']);
    expect(projectSchema.safeParse(changed).success).toBe(true);
  });

  it('are taken over once by cartoons from when they were shared', () => {
    const { ownModels: _, ...before } = starterProject(options);
    const own = withOwnModels({ ...before, ai: { writer: { connection: 'mine', model: 'm' } } }, ai);
    expect(own.ai).toEqual({ writer: { connection: 'mine', model: 'm' }, voice: ai.jobs.voice });
    expect(withOwnModels(own, { ...ai, jobs: { voice: { connection: 'new', model: 'n' } } })).toBe(own);
    expect(withOwnModels(storyProject(options), ai).ai).toBeUndefined();
    expect(projectSchema.safeParse(own).success).toBe(true);
  });
});

describe('what Google says about its models', () => {
  it('follows announced price changes, and admits what it does not know', () => {
    const at = (day: string) => knownGoogle('gemini-3.8-flash', new Date(day)).rates!.output;
    expect(at('2026-12-31')).toBeCloseTo(3.75e-6, 12);
    expect(at('2027-01-01')).toBeCloseTo(7.5e-6, 12);
    expect(knownGoogle('gemini-9-new')).toEqual({});
    expect(knownGoogle('constructor')).toEqual({});
    expect(knownGoogle('gemini-3.8-flash')).not.toHaveProperty('later');
  });
});

it('the demo can be tried for drawing', async () => {
  const { text } = await demo.generateText!({} as never, { model: 'demo', schema: { name: 'drawing', schema: {} }, messages: [{ role: 'user', content: `Draw this.${INPUT_MARK}{"name":"Car"}` }] } as never, AbortSignal.timeout(1000));
  expect(newDrawing(JSON.parse(text))).toHaveProperty('drawing');
});

it('asks for a model instead of quietly using the demo, once there is a choice', () => {
  const connection = (id: string, builtIn: boolean) => ({ id, provider: id, label: id, config: {}, secrets: {}, builtIn });
  const state = (...connections: AiState['connections']): AiState => ({ providers: [], connections, jobs: {} });
  const both = state(connection('demo', true), connection('mine', false));
  // Choosing a painter says nothing about who draws.
  const p = chooseModels(starterProject(options), { illustrator: { connection: 'mine', model: 'painter' } });
  expect(needsModel(both, p, 'drawer')).toBe(true);
  expect(needsModel(both, chooseModels(p, { drawer: demoChoice('drawer') }), 'drawer')).toBe(false);
  expect(needsModel(state(connection('demo', true)), p, 'drawer')).toBe(false);
});
