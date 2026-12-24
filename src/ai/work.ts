/** Asks AI for each kind of work and puts the answer in the cartoon as one undoable change. */
import { askStory, assetUrl, runAi } from '../api';
import { addSpending, findScene } from '../document/edit';
import { findElement, isSpeaker, nameOf, speakersOf } from '../elements';
import type { AiChoice, AiJob, Asset, Project, Speaker } from '../document/schema';
import { applyScene, applyScript, applyStoryboard, describeScene, plainScript } from '../document/storyboard';
import {
  applyTranslation, backgroundPrompt, linesToTranslate, linesToVoice, originalLanguage, placesOf, referencePicture, setPainting, setTake, wordsToTranslate,
} from '../document/takes';
import { newId } from '../document/templates';
import { SHAPES } from '../project';
import type { OpenProject } from '../projectStore';
import { languageName } from './languages';
import { readSpeech } from './speech';
import { tasksOf } from './tasks';
import type { AiState } from './types';

export const choiceFor = (p: Project, ai: AiState, job: AiJob): AiChoice => p.ai?.[job] ?? ai.jobs[job];
export const voiceFor = (p: Project, ai: AiState, speaker: Speaker | undefined): AiChoice => speaker?.voice ?? choiceFor(p, ai, 'voice');

const now = (open: OpenProject) => open.getState().project;

/** Runs work whose result changes the project, unless it was cancelled in the meantime. */
const apply = (open: OpenProject, signal: AbortSignal, change: (p: Project) => Project, merge?: string) => {
  if (signal.aborted) throw new Error('Cancelled.');
  open.update(change, merge);
};

export const writeScript = (open: OpenProject, ai: AiState, language: string, note: string | null) => tasksOf(open).run('script', async (signal) => {
  const p = now(open);
  const story = p.story!;
  const choice = choiceFor(p, ai, 'writer');
  const { value, usd } = await askStory('script', choice, {
    topic: p.brief, tone: story.tone, seconds: story.seconds, shape: p.shape, language: languageName(language),
    current: note !== null && story.script ? plainScript(story.script) : null, note: note ?? '',
  }, signal);
  apply(open, signal, (x) => addSpending(applyScript(x, value, language), 'writer', choice.model, usd));
});

export const makeStoryboard = (open: OpenProject, ai: AiState, note = '') => tasksOf(open).run('storyboard', async (signal) => {
  const p = now(open);
  const choice = choiceFor(p, ai, 'director');
  const asked = p.story!.script!;
  const { value, usd } = await askStory('storyboard', choice, { ...plainScript(asked), shape: p.shape, note }, signal);
  // The directions go by line number, so they belong to the script as it was when asked.
  apply(open, signal, (x) => addSpending(applyStoryboard({ ...x, story: { ...x.story!, script: asked } }, value), 'director', choice.model, usd));
});

export const sceneTask = (sceneId: string) => `scene/${sceneId}`;
export const changeScene = (open: OpenProject, ai: AiState, sceneId: string, instruction: string) => tasksOf(open).run(sceneTask(sceneId), async (signal) => {
  const p = now(open);
  const scene = findScene(p, sceneId);
  if (!scene) return;
  const choice = choiceFor(p, ai, 'director');
  const { value, usd } = await askStory('scene', choice, {
    shape: p.shape, language: languageName(p.activeLanguage), instruction, characters: speakersOf(p).map((c) => c.name), scene: describeScene(p, scene),
  }, signal);
  if (!findScene(now(open), sceneId)) throw new Error('That scene was deleted while AI was working on it.');
  apply(open, signal, (x) => addSpending(applyScene(x, sceneId, value), 'director', choice.model, usd));
});

export const translateTask = (language: string) => `translate/${language}`;
export const translate = (open: OpenProject, ai: AiState, to: string) => tasksOf(open).run(translateTask(to), async (signal) => {
  const p = now(open);
  const from = originalLanguage(p);
  const lines = [
    ...linesToTranslate(p, to).map(({ clip }) => ({ id: clip.id, character: nameOf(p, clip.elementId), text: clip.versions[from].text })),
    ...wordsToTranslate(p, to).map((e) => ({ id: e.id, character: 'Text on screen', text: e.versions[from].text })),
  ];
  if (lines.length === 0) return;
  const choice = choiceFor(p, ai, 'translator');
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

export function choiceForItem(p: Project, ai: AiState, item: Item): AiChoice {
  if (item.kind === 'picture') return choiceFor(p, ai, 'background');
  const clip = findScene(p, item.sceneId)?.clips.find((c) => c.id === item.clipId);
  const speaker = clip?.type === 'dialogue' ? findElement(p, clip.elementId) : undefined;
  return voiceFor(p, ai, speaker && isSpeaker(speaker) ? speaker : undefined);
}

const fetchAsset = async (p: Project, file: string, signal: AbortSignal) => {
  const response = await fetch(`/api/projects/${p.id}/assets/${file}`, { signal });
  if (!response.ok) throw new Error('The studio could not read back what AI made.');
  return response;
};

async function makeVoice(open: OpenProject, ai: AiState, item: Extract<Item, { kind: 'voice' }>, language: string, merge: string, signal: AbortSignal) {
  const p = now(open);
  const clip = findScene(p, item.sceneId)?.clips.find((c) => c.id === item.clipId);
  const text = clip?.type === 'dialogue' ? clip.versions[language]?.text ?? '' : '';
  if (!text.trim()) return;
  const choice = choiceForItem(p, ai, item);
  const result = await runAi(p.id, { job: 'voice', choice, input: text }, signal);
  if (result.kind !== 'speech' || !result.file) throw new Error('The voice service did not send a sound.');
  const { duration, fileDuration, mouth } = await readSpeech(await (await fetchAsset(p, result.file, signal)).arrayBuffer(), text, language, signal);
  const asset: Asset = { id: newId(), kind: 'audio', file: result.file, name: `Voice: ${text}`.slice(0, 60), duration: fileDuration };
  apply(open, signal, (x) => addSpending(
    setTake(x, item.sceneId, item.clipId, language, asset, { assetId: asset.id, text, duration, mouth }), 'voice', choice.model, result.usd), merge);
}

async function makePicture(open: OpenProject, ai: AiState, { placeId }: Extract<Item, { kind: 'picture' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const place = findElement(p, placeId)?.about?.trim();
  if (!place) return;
  const choice = choiceFor(p, ai, 'background');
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
export const make = (open: OpenProject, ai: AiState, items: Item[]) => tasksOf(open).run(MAKE, async (signal, step) => {
  const language = now(open).activeLanguage;
  const merge = `drag:make-${newId()}`;
  const failures: unknown[] = [];
  const work = async (queue: Item[]) => {
    for (let item = queue.shift(); item && !signal.aborted && failures.length === 0; item = queue.shift()) {
      try {
        if (item.kind === 'voice') await makeVoice(open, ai, item, language, merge, signal);
        else await makePicture(open, ai, item, merge, signal);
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
