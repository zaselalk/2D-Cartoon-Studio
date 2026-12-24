/** Asks AI for each kind of work and puts the answer in the cartoon as one undoable change. */
import { askStory, assetUrl, runAi } from '../api';
import { changedDrawing, type Checked, type Drawing, newDrawing } from '../document/drawing';
import { addSpending, findScene } from '../document/edit';
import { findElement, isSpeaker, nameOf, speakersOf } from '../elements';
import type { AiChoice, Asset, Project } from '../document/schema';
import { applyScene, applyScript, applyStoryboard, describeScene, plainScript } from '../document/storyboard';
import {
  applyTranslation, backgroundPrompt, linesToTranslate, linesToVoice, originalLanguage, placesOf, referencePicture, setPainting, setTake, wordsToTranslate,
} from '../document/takes';
import { newId } from '../document/templates';
import { SHAPES } from '../project';
import type { OpenProject } from '../projectStore';
import { choiceFor, voiceFor } from './choices';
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

export const writeScript = (open: OpenProject, language: string, note: string | null) => tasksOf(open).run('script', async (signal) => {
  const p = now(open);
  const story = p.story!;
  const choice = choiceFor(p, 'writer');
  const { value, usd } = await askStory('script', choice, {
    topic: p.brief, tone: story.tone, seconds: story.seconds, shape: p.shape, language: languageName(language),
    current: note !== null && story.script ? plainScript(story.script) : null, note: note ?? '',
  }, signal);
  apply(open, signal, (x) => addSpending(applyScript(x, value, language), 'writer', choice.model, usd));
});

export const makeStoryboard = (open: OpenProject, note = '') => tasksOf(open).run('storyboard', async (signal) => {
  const p = now(open);
  const choice = choiceFor(p, 'director');
  const asked = p.story!.script!;
  const { value, usd } = await askStory('storyboard', choice, { ...plainScript(asked), shape: p.shape, note }, signal);
  // The directions go by line number, so they belong to the script as it was when asked.
  apply(open, signal, (x) => addSpending(applyStoryboard({ ...x, story: { ...x.story!, script: asked } }, value), 'director', choice.model, usd));
});

export const sceneTask = (sceneId: string) => `scene/${sceneId}`;
export const changeScene = (open: OpenProject, sceneId: string, instruction: string) => tasksOf(open).run(sceneTask(sceneId), async (signal) => {
  const p = now(open);
  const scene = findScene(p, sceneId);
  if (!scene) return;
  const choice = choiceFor(p, 'director');
  const { value, usd } = await askStory('scene', choice, {
    shape: p.shape, language: languageName(p.activeLanguage), instruction, characters: speakersOf(p).map((c) => c.name), scene: describeScene(p, scene),
  }, signal);
  if (!findScene(now(open), sceneId)) throw new Error('That scene was deleted while AI was working on it.');
  apply(open, signal, (x) => addSpending(applyScene(x, sceneId, value), 'director', choice.model, usd));
});

// --- Drawings ----------------------------------------------------------------

export const drawTask = (elementId: string) => `draw/${elementId}`;

const askedFor = (p: Project, elementId: string) => {
  const e = findElement(p, elementId);
  return e?.kind === 'thing' ? { thing: e, material: { name: e.name.trim() || 'Thing', about: e.about?.trim() ?? '', style: p.style } } : null;
};

/** The drawing is put forward rather than used: what a thing looks like only changes when the user keeps it. */
function propose(open: OpenProject, elementId: string, model: string, usd: number | null, made: Checked, from: Drawing | null, wish: string, signal: AbortSignal) {
  // Paid for whatever happens to it next.
  open.record((p) => addSpending(p, 'drawer', model, usd));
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
  const { value, usd } = await askStory('drawing', choice, asked.material, signal);
  propose(open, elementId, choice.model, usd, newDrawing(value), null, '', signal);
});

export const changeDrawing = (open: OpenProject, elementId: string, change: string) => tasksOf(open).run(drawTask(elementId), async (signal) => {
  const p = now(open);
  const asked = askedFor(p, elementId);
  const drawing = asked?.thing.drawing;
  if (!asked || !drawing || !change) return;
  const choice = choiceFor(p, 'drawer');
  const { value, usd } = await askStory('redrawing', choice, { ...asked.material, change, drawing }, signal);
  propose(open, elementId, choice.model, usd, changedDrawing(drawing, value), drawing, change, signal);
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
  const { value, usd } = await askStory('translation', choice, { from: languageName(from), to: languageName(to), lines }, signal);
  const done = value.lines.flatMap(({ id, text }) => {
    const source = lines.find((l) => l.id === id)?.text;
    return source === undefined ? [] : [{ id, text, source }];
  });
  apply(open, signal, (x) => addSpending(applyTranslation(x, to, done), 'translator', choice.model, usd));
});

// --- Voices and backgrounds --------------------------------------------------

export type Item = { kind: 'voice'; sceneId: string; clipId: string } | { kind: 'picture'; placeId: string };

/** Everything still missing, in the language being worked on. */
export const missingItems = (p: Project): Item[] => [
  ...linesToVoice(p).map(({ scene, clip }): Item => ({ kind: 'voice', sceneId: scene.id, clipId: clip.id })),
  ...placesOf(p).filter((x) => !x.painted).map(({ place }): Item => ({ kind: 'picture', placeId: place.id })),
];

const voiceKey = (sceneId: string, clipId: string) => `${sceneId}/${clipId}`;
export const itemKey = (item: Item) => (item.kind === 'voice' ? voiceKey(item.sceneId, item.clipId) : `place/${item.placeId}`);

export function choiceForItem(p: Project, item: Item): AiChoice {
  if (item.kind === 'picture') return choiceFor(p, 'background');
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
  apply(open, signal, (x) => addSpending(
    setTake(x, item.sceneId, item.clipId, language, asset, { assetId: asset.id, text, duration, mouth }), 'voice', choice.model, result.usd), merge);
}

async function makePicture(open: OpenProject, { placeId }: Extract<Item, { kind: 'picture' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const place = findElement(p, placeId)?.about?.trim();
  if (!place) return;
  const choice = choiceFor(p, 'background');
  const result = await runAi(p.id, {
    job: 'background', choice, input: backgroundPrompt(p, place), aspectRatio: SHAPES[p.shape].ratio.join(':'), reference: referencePicture(p, placeId)?.file,
  }, signal);
  if (result.kind !== 'image' || !result.file) throw new Error('The picture service did not send a picture.');
  const picture = await createImageBitmap(await (await fetchAsset(p, result.file, signal)).blob()).catch(() => {
    throw new Error('The picture service sent a picture this app cannot read. Try another model.');
  });
  const asset: Asset = { id: newId(), kind: 'image', file: result.file, name: `Painted: ${place}`.slice(0, 60), width: picture.width, height: picture.height };
  picture.close();
  apply(open, signal, (x) => addSpending(setPainting(x, placeId, asset), 'background', choice.model, result.usd), merge);
}

const VOICES_AT_ONCE = 3;
export const MAKE = 'make';

/** Makes voices and paintings. After a failure nothing new is started, but what is under way is kept. */
export const make = (open: OpenProject, items: Item[]) => tasksOf(open).run(MAKE, async (signal, step) => {
  const language = now(open).activeLanguage;
  const merge = `drag:make-${newId()}`;
  const failures: unknown[] = [];
  const work = async (queue: Item[]) => {
    for (let item = queue.shift(); item && !signal.aborted && failures.length === 0; item = queue.shift()) {
      try {
        if (item.kind === 'voice') await makeVoice(open, item, language, merge, signal);
        else await makePicture(open, item, merge, signal);
        step();
      } catch (error) {
        failures.push(error);
      }
    }
  };
  const voices = items.filter((i) => i.kind === 'voice');
  // One painting at a time, so that each can be matched to the one before.
  await Promise.all([work(items.filter((i) => i.kind === 'picture')), ...Array.from({ length: VOICES_AT_ONCE }, () => work(voices))]);
  if (failures.length) throw failures[0];
}, items.length);

export const assetSource = (p: Project, assetId: string | undefined) => {
  const asset = p.assets.find((a) => a.id === assetId);
  return asset && assetUrl(p.id, asset);
};
