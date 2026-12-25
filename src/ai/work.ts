/** Asks AI for each kind of work and puts the answer in the cartoon as one undoable change. */
import { askStory, assetUrl, runAi, uploadAsset } from '../api';
import { changedDrawing, type Checked, type Drawing, newDrawing } from '../document/drawing';
import { findScene, keepDrawing, setPart, versionOf } from '../document/edit';
import { applyGuide, describeForGuide, viewOfThing } from '../document/guide';
import { changedPart, type CheckedPart, newPart, type Part, type PartSlot, withFront } from '../document/parts';
import { factsFrom, usedFacts } from '../document/facts';
import { findElement, isSpeaker, nameOf } from '../elements';
import { cutOut, type Pixels, plainColorFor } from '../elements/cutout';
import { looksAlike, TINY } from '../elements/likeness';
import type { AiChoice, AiJob, Asset, ElementOf, Project, ScriptItem } from '../document/schema';
import {
  applyAdditions, applyItems, applyScene, applyScript, applyShowing, applyStoryboard, describeForAdditions, describeForShowing, describeScene, hostOf, isPieceOnly, labelsOf, plainScript,
  setStory,
} from '../document/storyboard';
import {
  applyTranslation, artToMake, backgroundPrompt, clothesOf, clothesToDraw, contextOf, isMade, linesToTranslate, linesToVoice, originalLanguage, paintingNear, picturePrompt, placesOf, setArt,
  setPainting, setTake, thingPrompt, wordsToTranslate,
} from '../document/takes';
import { newId } from '../document/templates';
import { SHAPES } from '../project';
import type { OpenProject } from '../projectStore';
import { choiceFor, voiceFor } from './choices';
import { artOf } from './needs';
import { sameStyle } from '../library/items';
import { languageName } from './languages';
import type { StoryReply } from './replies';
import { asDrawn } from '../document/linked';
import { picksIn, fillFrom, withoutDropped } from '../library/script';
import { fetchItem, likely } from '../library/store';
import { proposalsOf } from './proposals';
import { readSpeech } from './speech';
import { tasksOf } from './tasks';

const now = (open: OpenProject) => open.getState().project;
/** What every request for art is told. */
const sharedArt = (p: Project) => ({ style: p.style, ...(p.guide ? { guide: p.guide } : {}) });

/** Runs work whose result changes the project, unless it was cancelled in the meantime. */
const apply = (open: OpenProject, signal: AbortSignal, change: (p: Project) => Project, merge?: string) => {
  if (signal.aborted) throw new Error('Cancelled.');
  open.update(change, merge);
};

/** Looks things up on the web if asked to, and sorts what was found and the user's notes into facts. */
export const findFacts = (open: OpenProject, web: boolean) => {
  /** Kept in case the second request has to wait, since searching costs something. */
  let found: StoryReply['search'] | undefined = web ? undefined : { text: '', sources: [] };
  return tasksOf(open).run('facts', async (signal, step) => {
    const p = now(open);
    const choice = choiceFor(p, 'researcher');
    const notes = p.story!.facts?.notes ?? '';
    const { text: findings, sources } = found ??= (await askStory(p.id, 'search', choice, { topic: p.brief, notes }, signal)).value;
    step();
    const { value } = await askStory(p.id, 'facts', choice, { topic: p.brief, notes, findings, sources }, signal);
    apply(open, signal, (x) => {
      const before = x.story!.facts ?? { notes, list: [] };
      return setStory(x, { facts: { ...before, list: factsFrom(value, sources, before.list) } });
    });
  }, web ? 2 : 1);
};

export const writeScript = (open: OpenProject, language: string, note: string | null) => tasksOf(open).run('script', async (signal) => {
  const p = now(open);
  const story = p.story!;
  const choice = choiceFor(p, 'writer');
  const facts = usedFacts(p);
  const current = note !== null && story.script ? plainScript(asDrawn(p)!, facts) : null;
  const offered = await likely([p.brief, note ?? '', ...facts.map((f) => f.text), ...(current ? [...current.characters, ...current.items, ...current.places].map((x) => x.name) : [])].join(' '));
  const { value } = await askStory(p.id, 'script', choice, {
    topic: p.brief, tone: story.tone, seconds: story.seconds, shape: p.shape, language: languageName(language),
    telling: story.telling ?? null, facts: facts.map((f) => f.text),
    current, note: note ?? '', ...sharedArt(p),
    ...(offered.length ? { library: offered.map((e) => ({ kind: e.kind, name: e.name, description: [e.about.slice(0, 200), e.more.slice(0, 100)].filter(Boolean).join('. '), ...(sameStyle(e, p) ? {} : { otherStyle: true as const }) })) } : {}),
  }, signal);
  const write = (x: Project) => applyScript(x, value, language, facts);
  // What cannot be read is made new, like everything else the library does not have.
  const taken = (await Promise.all(picksIn(write(now(open)), value.library ?? [], offered).map(async ({ entry, pick }) => {
    const item = await fetchItem(p.id, entry.id).catch(() => null);
    return item ? [{ entry, item, pick }] : [];
  }))).flat();
  apply(open, signal, (x) => {
    const written = write(x);
    const found = picksIn(written, value.library ?? [], offered);
    const chosen = found.reduce((y, { id, entry, pick }) => {
      const item = taken.find((t) => t.entry === entry)?.item;
      return item ? fillFrom(y, id, item, pick.way, { why: pick.why, change: pick.change ?? undefined }) : y;
    }, written);
    const done = withoutDropped(chosen, x.story?.script);
    // That the library was looked through is worth knowing, even if nothing in it fits.
    return offered.length && !done.story!.script!.library ? setStory(done, { script: { ...done.story!.script!, library: [] } }) : done;
  });
});

/** Says what the pictures of a cartoon have in common, for one that was made before there were art guides. */
export const writeGuide = (open: OpenProject) => tasksOf(open).run('guide', async (signal) => {
  const p = now(open);
  const { value } = await askStory(p.id, 'guide', choiceFor(p, 'writer'), describeForGuide(p), signal);
  apply(open, signal, (x) => applyGuide(x, value));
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

/** Has the director give lines that are only spoken something to see. */
export const showLines = (open: OpenProject) => tasksOf(open).run('showing', async (signal) => {
  const p = now(open);
  const { value } = await askStory(p.id, 'showing', choiceFor(p, 'director'), describeForShowing(p), signal);
  apply(open, signal, (x) => applyShowing(x, value));
});

export const makeStoryboard = (open: OpenProject, note = '') => tasksOf(open).run('storyboard', async (signal) => {
  const p = now(open);
  const choice = choiceFor(p, 'director');
  const asked = p.story!.script!;
  const { value } = await askStory(p.id, 'storyboard', choice, { ...plainScript(asDrawn(p)!), shape: p.shape, note, host: hostOf(asked)?.name ?? null }, signal);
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
    elements: [...labelsOf(p)].map(([id, name]) => ({ name, kind: isPieceOnly(p, scene, id) ? 'thing, part of the background' : findElement(p, id)!.kind })), scene: describeScene(p, scene),
  }, signal);
  if (!findScene(now(open), sceneId)) throw new Error('That scene was deleted while AI was working on it.');
  apply(open, signal, (x) => applyScene(x, sceneId, value));
});

// --- Drawings ----------------------------------------------------------------

export const drawTask = (elementId: string) => `draw/${elementId}`;

const askedFor = (p: Project, elementId: string) => {
  const e = findElement(p, elementId);
  if (e?.kind !== 'thing') return null;
  const wanted = { name: e.name.trim() || 'Thing', about: e.about?.trim() ?? '', view: viewOfThing(e), why: e.why, ...contextOf(p, e) };
  return { thing: e, wanted, material: { ...wanted, ...sharedArt(p) } };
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

const partOf = (p: Project, elementId: string, slot: PartSlot) => { const e = findElement(p, elementId); return e?.kind === 'character' ? e.parts?.[slot] : undefined; };
const wornBy = (p: Project, elementId: string, slot: PartSlot, words: string) => {
  const e = findElement(p, elementId);
  return e?.kind === 'character' ? { part: e.parts?.[slot], material: { slot, words, character: { name: e.name, about: (e.about ?? '').slice(0, 2000) }, ...sharedArt(p) } } : null;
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

/** `wish` says what to do differently from the one there is. */
export type Item = { kind: 'voice'; sceneId: string; clipId: string } | { kind: 'picture'; placeId: string; wish?: string } | { kind: 'element'; elementId: string; wish?: string }
  | { kind: 'clothes'; elementId: string; slot: 'hat' | 'top' }
  /** The view from the front of something worn that is only drawn from the side. */
  | { kind: 'front'; elementId: string; slot: PartSlot };

/** Everything still missing, in the language being worked on. */
export const missingItems = (p: Project): Item[] => [
  ...linesToVoice(p).map(({ scene, clip }): Item => ({ kind: 'voice', sceneId: scene.id, clipId: clip.id })),
  ...placesOf(p).filter((x) => !x.painted).map(({ place }): Item => ({ kind: 'picture', placeId: place.id })),
  ...artToMake(p).filter((e) => !isMade(e)).map((e): Item => ({ kind: 'element', elementId: e.id })),
  ...clothesToDraw(p).map(({ character, slot }): Item => ({ kind: 'clothes', elementId: character.id, slot })),
];

/** Whether there is still something to make for an item asked for earlier. */
export function isStillThere(p: Project, item: Item, language: string): boolean {
  if (item.kind === 'voice') {
    const clip = findScene(p, item.sceneId)?.clips.find((c) => c.id === item.clipId);
    return clip?.type === 'dialogue' && !!clip.versions[language]?.text.trim();
  }
  if (item.kind === 'clothes') return clothesOf(p).some((c) => c.character.id === item.elementId && c.slot === item.slot && c.words.trim());
  if (item.kind === 'front') return !!partOf(p, item.elementId, item.slot);
  return !!findElement(p, item.kind === 'picture' ? item.placeId : item.elementId);
}

const voiceKey = (sceneId: string, clipId: string) => `${sceneId}/${clipId}`;
export const itemKey = (item: Item) => (item.kind === 'voice' ? voiceKey(item.sceneId, item.clipId) : item.kind === 'picture' ? `place/${item.placeId}`
  : item.kind === 'clothes' || item.kind === 'front' ? `${item.kind}/${partKey(item.elementId, item.slot)}` : `element/${item.elementId}`);

export function jobOfItem(p: Project, item: Item): AiJob {
  if (item.kind === 'voice') return 'voice';
  if (item.kind === 'picture') return 'background';
  if (item.kind === 'clothes' || item.kind === 'front') return 'drawer';
  const e = findElement(p, item.elementId);
  return e?.kind === 'thing' && artOf(p, e) === 'drawn' ? 'drawer' : 'illustrator';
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

/** A picture at the size it is compared at. */
function tiny(picture: ImageBitmap): Pixels {
  const canvas = new OffscreenCanvas(TINY, TINY);
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.imageSmoothingQuality = 'high';
  context.drawImage(picture, 0, 0, TINY, TINY);
  return context.getImageData(0, 0, TINY, TINY);
}
/** Another place whose painting looks nearly the same. */
async function lookalike(p: Project, placeId: string, painting: Pixels, signal: AbortSignal): Promise<string | undefined> {
  for (const { place } of placesOf(p)) {
    const file = place.id !== placeId && place.base.kind === 'image' && p.assets.find((a) => a.id === versionOf(place)?.assetId)?.file;
    if (!file) continue;
    const other = await readPicture(p, file, signal).catch(() => null);
    const alike = other && looksAlike(tiny(other), painting);
    other?.close();
    if (alike) return place.name || 'another place';
  }
  return undefined;
}

const fileOf = (p: Project, assetId: string | undefined) => p.assets.find((a) => a.id === assetId)?.file;
/** The painting to change, when there is a wish for one. */
const firstTry = (p: Project, wish: string | undefined, assetId: string | undefined) => {
  const reference = wish?.trim() ? fileOf(p, assetId) : undefined;
  return reference ? { reference, redo: true } : null;
};

async function makePicture(open: OpenProject, { placeId, wish: said }: Extract<Item, { kind: 'picture' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const element = findElement(p, placeId);
  const place = element?.about?.trim();
  if (!place || element?.kind !== 'place') return;
  const wish = said ?? element.change;
  const choice = choiceFor(p, 'background');
  // Another place's painting is never sent along: it would be copied.
  const result = await runAi(p.id, {
    job: 'background', choice, input: backgroundPrompt(p, element, wish), aspectRatio: SHAPES[p.shape].ratio.join(':'), ...firstTry(p, wish, versionOf(element)?.assetId),
  }, signal);
  if (result.kind !== 'image' || !result.file) throw new Error('The picture service did not send a picture.');
  const picture = await readPicture(p, result.file, signal);
  const asset: Asset = { id: newId(), kind: 'image', file: result.file, name: `Painted: ${place}`.slice(0, 60), width: picture.width, height: picture.height };
  const like = await lookalike(now(open), placeId, tiny(picture), signal);
  picture.close();
  apply(open, signal, (x) => setPainting(x, placeId, asset, like && `It came out nearly the same as “${like}”.`.slice(0, 300)), merge);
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

async function drawElement(open: OpenProject, thing: ElementOf<'thing'>, wish: string | undefined, merge: string, signal: AbortSignal) {
  const p = now(open);
  const { material } = askedFor(p, thing.id)!;
  const choice = choiceFor(p, 'drawer');
  const { drawing } = thing;
  const change = (wish ?? thing.change)?.trim();
  const made = drawing && change
    ? changedDrawing(drawing, (await askStory(p.id, 'redrawing', choice, { ...material, change, drawing }, signal)).value)
    : newDrawing((await askStory(p.id, 'drawing', choice, { ...material, ...(change ? { about: `${material.about}\n${change}` } : {}) }, signal)).value);
  if ('problems' in made) throw new Error(`The drawing of “${thing.name}” that came back could not be used. Try again.`);
  apply(open, signal, (x) => keepDrawing(x, thing.id, made.drawing, !!(drawing && change)), merge);
}

/** Whether a thing can be drawn in one request with others: one that starts from its description. */
export const canShare = (p: Project, item: Item): boolean => {
  const e = item.kind === 'element' ? findElement(p, item.elementId) : undefined;
  return item.kind === 'element' && !item.wish && !(e?.kind === 'thing' && e.change?.trim()) && jobOfItem(p, item) === 'drawer';
};

/** Draws several things in one request, so that they share their colours. Answers with those that came back unusable, to be asked for on their own. */
export async function drawTogether(open: OpenProject, jobs: { item: Item; merge: string; signal: AbortSignal }[], signal: AbortSignal): Promise<Item[]> {
  const p = now(open);
  const asked = jobs.flatMap((job) => { const x = job.item.kind === 'element' ? askedFor(p, job.item.elementId) : null; return x ? [{ ...job, ...x }] : []; });
  if (asked.length === 0) return [];
  const { value: { drawings } } = await askStory(p.id, 'drawings', choiceFor(p, 'drawer'), { things: asked.map((x) => x.wanted), ...sharedArt(p) }, signal);
  const is = (name: string, i: number) => drawings[i]?.name.trim().toLowerCase() === name.toLowerCase();
  return asked.flatMap(({ item, merge, signal: own, thing, wanted }, i) => {
    // Two things may have the same name, so its place in the list counts first.
    const found = drawings[is(wanted.name, i) ? i : drawings.findIndex((_, n) => is(wanted.name, n))];
    const made = found && newDrawing(found);
    if (!made || 'problems' in made) return [item];
    if (!own.aborted) apply(open, own, (x) => keepDrawing(x, thing.id, made.drawing, false), merge);
    return [];
  });
}

async function makeClothes(open: OpenProject, { elementId, slot }: Extract<Item, { kind: 'clothes' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const words = clothesOf(p).find((c) => c.character.id === elementId && c.slot === slot)?.words.trim();
  const asked = words && wornBy(p, elementId, slot, words);
  if (!asked) return;
  const { value } = await askStory(p.id, 'part', choiceFor(p, 'drawer'), asked.material, signal);
  const made = newPart(slot, words, value);
  if ('problems' in made) throw new Error('The drawing that came back could not be used. Try again.');
  apply(open, signal, (x) => setPart(x, elementId, slot, made.part), merge);
}

async function makeFront(open: OpenProject, { elementId, slot }: Extract<Item, { kind: 'front' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const part = partOf(p, elementId, slot);
  if (!part) return;
  const { material } = wornBy(p, elementId, slot, part.about || slot)!;
  const { value } = await askStory(p.id, 'front', choiceFor(p, 'drawer'), { ...material, part }, signal);
  const made = withFront(slot, part, value);
  if ('problems' in made) throw new Error('The drawing that came back could not be used. Try again.');
  apply(open, signal, (x) => {
    // It goes with the side it was drawn for. Another one may have been put on meanwhile.
    if (JSON.stringify(partOf(x, elementId, slot)?.drawing) !== JSON.stringify(part.drawing)) return x;
    return setPart(x, elementId, slot, made.part);
  }, merge);
}

/** Draws or paints a thing, or paints a full-screen picture. */
async function makeElement(open: OpenProject, item: Extract<Item, { kind: 'element' }>, merge: string, signal: AbortSignal) {
  const p = now(open);
  const e = findElement(p, item.elementId);
  if (e?.kind !== 'thing' && e?.kind !== 'picture') return;
  if (e.kind === 'thing' && jobOfItem(p, item) === 'drawer') return drawElement(open, e, item.wish, merge, signal);
  const words = `${e.name} ${e.about ?? ''}`;
  const wish = item.wish ?? e.change;
  const result = await runAi(p.id, {
    job: 'illustrator', choice: choiceFor(p, 'illustrator'), ...(firstTry(p, wish, e.assetId) ?? { reference: paintingNear(p, e.id)?.file }),
    ...(e.kind === 'thing' ? { input: thingPrompt(p, e, wish), aspectRatio: '1:1', cutout: plainColorFor(words) } : { input: picturePrompt(p, e, wish), aspectRatio: SHAPES[p.shape].ratio.join(':') }),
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

/** Makes one voice, painting or drawing and puts it in the cartoon. Everything with the same `merge` is undone together. */
export async function makeItem(open: OpenProject, item: Item, language: string, merge: string, signal: AbortSignal): Promise<void> {
  if (item.kind === 'voice') await makeVoice(open, item, language, merge, signal);
  else if (item.kind === 'picture') await makePicture(open, item, merge, signal);
  else if (item.kind === 'clothes') await makeClothes(open, item, merge, signal);
  else if (item.kind === 'front') await makeFront(open, item, merge, signal);
  else await makeElement(open, item, merge, signal);
}

export const assetSource = (p: Project, assetId: string | undefined) => {
  const asset = p.assets.find((a) => a.id === assetId);
  return asset && assetUrl(p.id, asset);
};
