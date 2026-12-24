/** Asks AI for each kind of work and puts the answer in the cartoon as one undoable change. */
import { askStory, assetUrl, runAi, uploadAsset } from '../api';
import { changedDrawing, type Checked, type Drawing, newDrawing } from '../document/drawing';
import { findScene, keepDrawing } from '../document/edit';
import { changedPart, type CheckedPart, newPart, type Part, type PartSlot } from '../document/parts';
import { factsFrom, usedFacts } from '../document/facts';
import { findElement, isSpeaker, nameOf } from '../elements';
import { cutOut, plainColorFor } from '../elements/cutout';
import type { AiChoice, AiJob, Asset, ElementOf, Project, ScriptItem } from '../document/schema';
import {
  applyAdditions, applyItems, applyScene, applyScript, applyStoryboard, describeForAdditions, describeScene, labelsOf, plainScript, setStory,
} from '../document/storyboard';
import {
  applyTranslation, artToMake, backgroundPrompt, isMade, linesToTranslate, linesToVoice, originalLanguage, paintingNear, picturePrompt, placesOf, referencePicture, setArt,
  setPainting, setTake, thingPrompt, wordsToTranslate,
} from '../document/takes';
import { newId } from '../document/templates';
import { SHAPES } from '../project';
import type { OpenProject } from '../projectStore';
import { choiceFor, voiceFor } from './choices';
import { artOf } from './needs';
import { languageName } from './languages';
import { proposalsOf } from './proposals';
import { readSpeech } from './speech';
import { tasksOf } from './tasks';

const now = (open: OpenProject) => open.getState().project;

/** Runs work whose result changes the project, unless it was cancelled in the meantime. */
const apply = (open: OpenProject, signal: AbortSignal, change: (p: Project) => Project, merge?: string) => {
  if (signal.aborted) throw new Error('Cancelled.');
  open.update(change, merge);
};

/** Looks things up on the web if asked to, and sorts what was found and the user's notes into facts. */
export const findFacts = (open: OpenProject, web: boolean) => tasksOf(open).run('facts', async (signal, step) => {
  const p = now(open);
  const choice = choiceFor(p, 'researcher');
  const notes = p.story!.facts?.notes ?? '';
  const found = web ? (await askStory(p.id, 'search', choice, { topic: p.brief, notes }, signal)).value : { text: '', sources: [] };
  step();
  const { value } = await askStory(p.id, 'facts', choice, { topic: p.brief, notes, findings: found.text, sources: found.sources }, signal);
  apply(open, signal, (x) => {
    const before = x.story!.facts ?? { notes, list: [] };
    return setStory(x, { facts: { ...before, list: factsFrom(value, found.sources, before.list) } });
  });
}, web ? 2 : 1);

export const writeScript = (open: OpenProject, language: string, note: string | null) => tasksOf(open).run('script', async (signal) => {
  const p = now(open);
  const story = p.story!;
  const choice = choiceFor(p, 'writer');
  const facts = usedFacts(p);
  const { value } = await askStory(p.id, 'script', choice, {
    topic: p.brief, tone: story.tone, seconds: story.seconds, shape: p.shape, language: languageName(language),
    telling: story.telling ?? null, facts: facts.map((f) => f.text),
    current: note !== null && story.script ? plainScript(story.script, facts) : null, note: note ?? '',
  }, signal);
  apply(open, signal, (x) => applyScript(x, value, language, facts));
});

/** Lists what a script from before there were things talks about. Its lines stay as they are. */
export const findItems = (open: OpenProject) => tasksOf(open).run('items', async (signal) => {
  const p = now(open);
  const asked = p.story!.script!;
  const { value } = await askStory(p.id, 'items', choiceFor(p, 'writer'), plainScript(asked), signal);
  apply(open, signal, (x) => (x.story?.script ? applyItems(x, value) : x));
});

/** Has the director show things the scenes leave out so far. */
export const addMissing = (open: OpenProject, items: ScriptItem[]) => tasksOf(open).run('additions', async (signal) => {
  const p = now(open);
  const { value } = await askStory(p.id, 'additions', choiceFor(p, 'director'), describeForAdditions(p, items), signal);
  apply(open, signal, (x) => applyAdditions(x, items, value));
});

export const makeStoryboard = (open: OpenProject, note = '') => tasksOf(open).run('storyboard', async (signal) => {
  const p = now(open);
  const choice = choiceFor(p, 'director');
  const asked = p.story!.script!;
  const { value } = await askStory(p.id, 'storyboard', choice, { ...plainScript(asked), shape: p.shape, note }, signal);
  // The directions go by line number, so they belong to the script as it was when asked.
  apply(open, signal, (x) => applyStoryboard({ ...x, story: { ...x.story!, script: asked } }, value));
});

export const sceneTask = (sceneId: string) => `scene/${sceneId}`;
export const changeScene = (open: OpenProject, sceneId: string, instruction: string) => tasksOf(open).run(sceneTask(sceneId), async (signal) => {
  const p = now(open);
  const scene = findScene(p, sceneId);
  if (!scene) return;
  const choice = choiceFor(p, 'director');
  const { value } = await askStory(p.id, 'scene', choice, {
    shape: p.shape, language: languageName(p.activeLanguage), instruction,
    elements: [...labelsOf(p)].map(([id, name]) => ({ name, kind: findElement(p, id)!.kind })), scene: describeScene(p, scene),
  }, signal);
  if (!findScene(now(open), sceneId)) throw new Error('That scene was deleted while AI was working on it.');
  apply(open, signal, (x) => applyScene(x, sceneId, value));
});

// --- Drawings ----------------------------------------------------------------

export const drawTask = (elementId: string) => `draw/${elementId}`;

const askedFor = (p: Project, elementId: string) => {
  const e = findElement(p, elementId);
  return e?.kind === 'thing' ? { thing: e, material: { name: e.name.trim() || 'Thing', about: e.about?.trim() ?? '', style: p.style } } : null;
};

/** The drawing is put forward rather than used: what a thing looks like only changes when the user keeps it. */
function propose(open: OpenProject, elementId: string, made: Checked, from: Drawing | null, wish: string, signal: AbortSignal) {
  if (signal.aborted) return;
  if ('problems' in made) throw new Error('The drawing that came back could not be used. Try again.');
  if (!askedFor(now(open), elementId)) throw new Error('That thing was deleted while AI was drawing it.');
  proposalsOf(open).set(elementId, { drawing: made.drawing, from, wish });
}

export const drawThing = (open: OpenProject, elementId: string) => tasksOf(open).run(drawTask(elementId), async (signal) => {
  const p = now(open);
  const asked = askedFor(p, elementId);
  if (!asked) return;
  const choice = choiceFor(p, 'drawer');
  const { value } = await askStory(p.id, 'drawing', choice, asked.material, signal);
  propose(open, elementId, newDrawing(value), null, '', signal);
});

export const changeDrawing = (open: OpenProject, elementId: string, change: string) => tasksOf(open).run(drawTask(elementId), async (signal) => {
  const p = now(open);
  const asked = askedFor(p, elementId);
  const drawing = asked?.thing.drawing;
  if (!asked || !drawing || !change) return;
  const choice = choiceFor(p, 'drawer');
  const { value } = await askStory(p.id, 'redrawing', choice, { ...asked.material, change, drawing }, signal);
  propose(open, elementId, changedDrawing(drawing, value), drawing, change, signal);
});

/** Which of a character's parts a drawing is for. Part of the names of its task and its proposal. */
export const partKey = (elementId: string, slot: PartSlot) => `${elementId}/${slot}`;

const wornBy = (p: Project, elementId: string, slot: PartSlot, words: string) => {
  const e = findElement(p, elementId);
  return e?.kind === 'character' ? { part: e.parts?.[slot], material: { slot, words, character: { name: e.name, about: (e.about ?? '').slice(0, 2000) }, style: p.style } } : null;
};

function proposePart(open: OpenProject, elementId: string, slot: PartSlot, made: CheckedPart, from: Part | null, wish: string, signal: AbortSignal) {
  if (signal.aborted) return;
  if ('problems' in made) throw new Error('The drawing that came back could not be used. Try again.');
  if (findElement(now(open), elementId)?.kind !== 'character') throw new Error('That character was deleted while AI was drawing.');
  const { drawing, ...part } = made.part;
  proposalsOf(open).set(partKey(elementId, slot), { drawing, from: from?.drawing ?? null, wish, part });
}

export const drawPart = (open: OpenProject, elementId: string, slot: PartSlot, words: string) => tasksOf(open).run(drawTask(partKey(elementId, slot)), async (signal) => {
  const p = now(open);
  const asked = wornBy(p, elementId, slot, words);
  if (!asked || !words) return;
  const { value } = await askStory(p.id, 'part', choiceFor(p, 'drawer'), asked.material, signal);
  proposePart(open, elementId, slot, newPart(slot, words, value), null, words, signal);
});

export const changePart = (open: OpenProject, elementId: string, slot: PartSlot, change: string) => tasksOf(open).run(drawTask(partKey(elementId, slot)), async (signal) => {
  const p = now(open);
  const part = wornBy(p, elementId, slot, '')?.part;
  if (!part || !change) return;
  const { value } = await askStory(p.id, 'repart', choiceFor(p, 'drawer'), { ...wornBy(p, elementId, slot, part.about || slot)!.material, change, part }, signal);
  proposePart(open, elementId, slot, changedPart(slot, part, value), part, change, signal);
});

// --- Translation -------------------------------------------------------------

export const translateTask = (language: string) => `translate/${language}`;
export const translate = (open: OpenProject, to: string) => tasksOf(open).run(translateTask(to), async (signal) => {
  const p = now(open);
  const from = originalLanguage(p);
  const lines = [
    ...linesToTranslate(p, to).map(({ clip }) => ({ id: clip.id, character: nameOf(p, clip.elementId), text: clip.versions[from].text })),
    ...wordsToTranslate(p, to).map((e) => ({ id: e.id, character: 'Text on screen', text: e.versions[from].text })),
  ];
  if (lines.length === 0) return;
  const choice = choiceFor(p, 'translator');
  const { value } = await askStory(p.id, 'translation', choice, { from: languageName(from), to: languageName(to), lines }, signal);
  const done = value.lines.flatMap(({ id, text }) => {
    const source = lines.find((l) => l.id === id)?.text;
    return source === undefined ? [] : [{ id, text, source }];
  });
  apply(open, signal, (x) => applyTranslation(x, to, done));
});

// --- Voices, backgrounds, things and pictures --------------------------------

export type Item = { kind: 'voice'; sceneId: string; clipId: string } | { kind: 'picture'; placeId: string } | { kind: 'element'; elementId: string };

/** Everything still missing, in the language being worked on. */
export const missingItems = (p: Project): Item[] => [
  ...linesToVoice(p).map(({ scene, clip }): Item => ({ kind: 'voice', sceneId: scene.id, clipId: clip.id })),
  ...placesOf(p).filter((x) => !x.painted).map(({ place }): Item => ({ kind: 'picture', placeId: place.id })),
  ...artToMake(p).filter((e) => !isMade(e)).map((e): Item => ({ kind: 'element', elementId: e.id })),
];

const voiceKey = (sceneId: string, clipId: string) => `${sceneId}/${clipId}`;
export const itemKey = (item: Item) => (item.kind === 'voice' ? voiceKey(item.sceneId, item.clipId) : item.kind === 'picture' ? `place/${item.placeId}` : `element/${item.elementId}`);

export function jobOfItem(p: Project, item: Item): AiJob {
  if (item.kind === 'voice') return 'voice';
  if (item.kind === 'picture') return 'background';
  const e = findElement(p, item.elementId);
  return e?.kind === 'thing' && artOf(e) === 'drawn' ? 'drawer' : 'illustrator';
}

export function choiceForItem(p: Project, item: Item): AiChoice {
  if (item.kind !== 'voice') return choiceFor(p, jobOfItem(p, item));
  const clip = findScene(p, item.sceneId)?.clips.find((c) => c.id === item.clipId);
  const speaker = clip?.type === 'dialogue' ? findElement(p, clip.elementId) : undefined;
  return voiceFor(p, speaker && isSpeaker(speaker) ? speaker : undefined);
}

const fetchAsset = async (p: Project, file: string, signal: AbortSignal) => {
  const response = await fetch(`/api/projects/${p.id}/assets/${file}`, { signal });
  if (!response.ok) throw new Error('The studio could not read back what AI made.');
  return response;
};

async function makeVoice(open: OpenProject, item: Extract<Item, { kind: 'voice' }>, language: string, merge: string, signal: AbortSignal) {
  const p = now(open);
  const clip = findScene(p, item.sceneId)?.clips.find((c) => c.id === item.clipId);
  const text = clip?.type === 'dialogue' ? clip.versions[language]?.text ?? '' : '';
  if (!text.trim()) return;
  const choice = choiceForItem(p, item);
  const result = await runAi(p.id, { job: 'voice', choice, input: text }, signal);
  if (result.kind !== 'speech' || !result.file) throw new Error('The voice service did not send a sound.');
  const { duration, fileDuration, mouth } = await readSpeech(await (await fetchAsset(p, result.file, signal)).arrayBuffer(), text, language, signal);
  const asset: Asset = { id: newId(), kind: 'audio', file: result.file, name: `Voice: ${text}`.slice(0, 60), duration: fileDuration };
  apply(open, signal, (x) => setTake(x, item.sceneId, item.clipId, language, asset, { assetId: asset.id, text, duration, mouth }), merge);
}

/** The size and pixels of a picture AI made. */
async function readPicture(p: Project, file: string, signal: AbortSignal): Promise<ImageBitmap> {
  return createImageBitmap(await (await fetchAsset(p, file, signal)).blob()).catch(() => {
    throw new Error('The picture service sent a picture this app cannot read. Try another model.');
  });
}

async function makePicture(open: OpenProject, { placeId }: Extract<Item, { kind: 'picture' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const element = findElement(p, placeId);
  const place = element?.about?.trim();
  if (!place || element?.kind !== 'place') return;
  const choice = choiceFor(p, 'background');
  const result = await runAi(p.id, {
    job: 'background', choice, input: backgroundPrompt(p, place, element), aspectRatio: SHAPES[p.shape].ratio.join(':'), reference: referencePicture(p, placeId)?.file,
  }, signal);
  if (result.kind !== 'image' || !result.file) throw new Error('The picture service did not send a picture.');
  const picture = await readPicture(p, result.file, signal);
  const asset: Asset = { id: newId(), kind: 'image', file: result.file, name: `Painted: ${place}`.slice(0, 60), width: picture.width, height: picture.height };
  picture.close();
  apply(open, signal, (x) => setPainting(x, placeId, asset), merge);
}

/** Larger than a thing is ever shown, and small enough to cut out quickly. */
const LARGEST_THING = 1400;

/** Takes a thing off its background and keeps the result as a picture of its own. */
async function cutOutThing(p: Project, file: string, name: string, signal: AbortSignal): Promise<{ asset: Asset; problem?: string }> {
  const painted = await readPicture(p, file, signal);
  const scale = Math.min(1, LARGEST_THING / Math.max(painted.width, painted.height));
  const canvas = new OffscreenCanvas(Math.round(painted.width * scale), Math.round(painted.height * scale));
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(painted, 0, 0, canvas.width, canvas.height);
  painted.close();
  const { picture, problem } = cutOut(context.getImageData(0, 0, canvas.width, canvas.height));
  const { width, height } = picture;
  Object.assign(canvas, { width, height });
  context.putImageData(new ImageData(new Uint8ClampedArray(picture.data), width, height), 0, 0);
  const stored = await uploadAsset(p.id, await canvas.convertToBlob({ type: 'image/png' }), 'image/png');
  return { asset: { id: newId(), kind: 'image', file: stored.file, name, width, height }, problem };
}

async function drawElement(open: OpenProject, thing: ElementOf<'thing'>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const { value } = await askStory(p.id, 'drawing', choiceFor(p, 'drawer'), askedFor(p, thing.id)!.material, signal);
  const made = newDrawing(value);
  if ('problems' in made) throw new Error(`The drawing of “${thing.name}” that came back could not be used. Try again.`);
  apply(open, signal, (x) => keepDrawing(x, thing.id, made.drawing, false), merge);
}

/** Draws or paints a thing, or paints a full-screen picture. */
async function makeElement(open: OpenProject, item: Extract<Item, { kind: 'element' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const e = findElement(p, item.elementId);
  if (e?.kind !== 'thing' && e?.kind !== 'picture') return;
  if (e.kind === 'thing' && jobOfItem(p, item) === 'drawer') return drawElement(open, e, merge, signal);
  const words = `${e.name} ${e.about ?? ''}`;
  const result = await runAi(p.id, {
    job: 'illustrator', choice: choiceFor(p, 'illustrator'), reference: paintingNear(p, e.id)?.file,
    ...(e.kind === 'thing' ? { input: thingPrompt(p, e), aspectRatio: '1:1', cutout: plainColorFor(words) } : { input: picturePrompt(p, e), aspectRatio: SHAPES[p.shape].ratio.join(':') }),
  }, signal);
  if (result.kind !== 'image' || !result.file) throw new Error('The picture service did not send a picture.');
  const name = `Painted: ${e.name || e.about}`.slice(0, 60);
  if (e.kind === 'thing') {
    const { asset, problem } = await cutOutThing(p, result.file, name, signal);
    return apply(open, signal, (x) => setArt(x, e.id, asset, problem), merge);
  }
  const picture = await readPicture(p, result.file, signal);
  const asset: Asset = { id: newId(), kind: 'image', file: result.file, name, width: picture.width, height: picture.height };
  picture.close();
  apply(open, signal, (x) => setArt(x, e.id, asset), merge);
}

const VOICES_AT_ONCE = 3;
const DRAWINGS_AT_ONCE = 2;
export const MAKE = 'make';

/** Makes voices, paintings and drawings. After a failure nothing new is started, but what is under way is kept. */
export const make = (open: OpenProject, items: Item[]) => tasksOf(open).run(MAKE, async (signal, step) => {
  const language = now(open).activeLanguage;
  const merge = `drag:make-${newId()}`;
  const failures: unknown[] = [];
  const work = async (queue: Item[]) => {
    for (let item = queue.shift(); item && !signal.aborted && failures.length === 0; item = queue.shift()) {
      try {
        if (item.kind === 'voice') await makeVoice(open, item, language, merge, signal);
        else if (item.kind === 'picture') await makePicture(open, item, merge, signal);
        else await makeElement(open, item, merge, signal);
        step();
      } catch (error) {
        failures.push(error);
      }
    }
  };
  const p = now(open);
  const of = (...jobs: AiJob[]) => items.filter((i) => jobs.includes(jobOfItem(p, i)));
  const [voices, drawings] = [of('voice'), of('drawer')];
  const several = (count: number, queue: Item[]) => Array.from({ length: count }, () => work(queue));
  // One painting at a time, places first, so that each can be matched to the ones before.
  await Promise.all([work([...of('background'), ...of('illustrator')]), ...several(VOICES_AT_ONCE, voices), ...several(DRAWINGS_AT_ONCE, drawings)]);
  if (failures.length) throw failures[0];
}, items.length);

export const assetSource = (p: Project, assetId: string | undefined) => {
  const asset = p.assets.find((a) => a.id === assetId);
  return asset && assetUrl(p.id, asset);
};
