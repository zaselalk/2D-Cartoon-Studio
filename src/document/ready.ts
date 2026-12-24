/** What is worth a look before a cartoon is exported. Nothing here stops an export: every finding may be on purpose. */
import type { VoiceInfo } from '../ai/types';
import { voiceFor } from '../ai/choices';
import { languageName } from '../ai/languages';
import { findElement, isSpeaker, nameOf } from '../elements';
import { canFaceUs } from '../elements/character';
import type { ThingPose } from '../elements/thing';
import { GROUND } from '../elements/world';
import { evaluate, FACE_HEIGHT, type ScenePose, seenAt } from '../evaluate';
import { formatOf } from '../project';
import { removeClip, setPosition } from './edit';
import { layoutProject, type PlacedClip } from './layout';
import type { AiChoice, ClipOf, Project } from './schema';
import { allLines, artToMake, clothesToDraw, isMade, linesToTranslate, linesToVoice, placesOf } from './takes';
import { NEW_LINE } from './templates';

export interface Finding {
  id: string;
  text: string;
  /** What comes of it. */
  why: string;
  /** Where to see it, in seconds from the start, and what to select there. */
  at?: { time: number; sceneId: string; clipId?: string; elementId?: string };
  /** A change that settles it. */
  fix?: { label: string; change: (p: Project) => Project };
  /** It is settled on the screen with voices and art. */
  voices?: string;
}

const list = (names: string[]) => {
  const all = [...new Set(names.map((n) => n || 'No name'))];
  return all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} and ${all.at(-1)}`;
};
const lines = (n: number) => `${n} ${n === 1 ? 'line' : 'lines'}`;
const base = (code: string) => code.toLowerCase().split('-')[0];
const aOrAn = (word: string) => `${/^[aeiou]/i.test(word) ? 'an' : 'a'} ${word}`;

/** Seconds between two looks at the picture. */
const STEP = 0.25;
/** Shorter than this, something out of view goes unnoticed. */
const NOTICED = 0.5;
/** A little of something may stick out of the picture without looking like a mistake. */
const WHOLE = 0.9;

interface View { left: number; right: number; top: number; bottom: number }

const viewOf = (p: Project, { camera }: ScenePose): View => {
  const { viewWidth, viewHeight } = formatOf(p);
  const [w, h] = [viewWidth / camera.zoom / 2, viewHeight / camera.zoom / 2];
  return { left: camera.x - w, right: camera.x + w, top: camera.y - h, bottom: camera.y + h };
};

/** How much of a thing can be seen, from 0 to 1. */
function shownOf(thing: ThingPose, view: View): number {
  const across = Math.min(view.right, thing.x + thing.width / 2) - Math.max(view.left, thing.x - thing.width / 2);
  const down = Math.min(view.bottom, thing.y) - Math.max(view.top, thing.y - thing.height);
  return across <= 0 || down <= 0 ? 0 : (across * down) / (thing.width * thing.height);
}

/** What is in the picture all the time, though the camera follows people about. */
const common = (views: View[]): View => ({
  left: Math.max(...views.map((v) => v.left)), right: Math.min(...views.map((v) => v.right)), top: Math.max(...views.map((v) => v.top)), bottom: Math.min(...views.map((v) => v.bottom)),
});

/** Moves a thing just far enough to be seen whole. */
const bringIn = (sceneId: string, time: number, thing: ThingPose, view: View) => (p: Project): Project => {
  const x = Math.min(view.right - thing.width / 2, Math.max(view.left + thing.width / 2, thing.x));
  const foot = Math.min(view.bottom, Math.max(view.top + thing.height, thing.y));
  return setPosition(p, sceneId, thing.id, time, { ...(x === thing.x ? {} : { x }), ...(foot === thing.y ? {} : { y: GROUND - foot }) });
};

/** Speakers and things that the picture does not show as it should, found by looking through the whole cartoon. */
function outOfView(p: Project): Finding[] {
  const found: (Finding & { at: NonNullable<Finding['at']> })[] = [];
  for (const { scene, start, duration, clips } of layoutProject(p).scenes) {
    const cameras = clips.filter((c): c is PlacedClip<ClipOf<'camera'>> => c.clip.type === 'camera');
    /** Per line or thing: how long something was wrong, and how it looked when it began. */
    const wrong = new Map<string, { since: number; seconds: number; thing?: ThingPose }>();
    /** What the picture showed while a thing stood where it did. */
    const views = new Map<string, View[]>();
    const spotOf = (thing: ThingPose) => `${thing.id}/${thing.x}/${thing.y}`;
    const note = (id: string, time: number, thing?: ThingPose) => {
      const before = wrong.get(id);
      if (before) before.seconds += STEP;
      else wrong.set(id, { since: time, seconds: STEP, thing });
    };
    for (let time = 0; time < duration; time += STEP) {
      const pose = evaluate(p, start + time);
      const view = viewOf(p, pose);
      const camera = cameras.findLast((c) => c.start <= time);
      // While a full-screen picture covers everything, nobody is expected to be seen.
      if (pose.elements.some((e) => e.kind === 'picture' && e.layer === 'overAll' && e.alpha > 0.5)) continue;
      for (const { clip, start: from, end } of clips) {
        if (clip.type !== 'dialogue' || time < from || time >= end) continue;
        const speaker = pose.characters.find((c) => c.id === clip.elementId);
        // Looking at someone who listens is a choice.
        const looksElsewhere = camera?.clip.target !== undefined && camera.clip.target !== clip.elementId;
        const x = speaker && seenAt(speaker, pose.camera.x);
        // The middle of the face of someone who stands high up.
        const face = speaker?.base ? GROUND - speaker.base - FACE_HEIGHT * speaker.scale : undefined;
        if (x !== undefined && !looksElsewhere && (x < view.left || x > view.right || (face !== undefined && (face < view.top || face > view.bottom)))) note(clip.id, time);
      }
      // Closer shots cut things off as a matter of course.
      if (camera && (camera.clip.shot !== 'wide' || time < camera.start + camera.clip.ease)) continue;
      for (const thing of pose.elements) {
        if (thing.kind !== 'thing' || thing.piece || thing.alpha < 1 || thing.pop !== 1 || thing.slide > 0 || thing.width > view.right - view.left) continue;
        if (clips.some((c) => c.clip.type === 'move' && c.clip.elementId === thing.id && time >= c.start && time < c.end)) continue;
        views.set(spotOf(thing), [...views.get(spotOf(thing)) ?? [], view]);
        const shown = shownOf(thing, view);
        // Something wholly outside is waiting to come in, or has left.
        if (shown > 0.02 && shown < WHOLE) note(thing.id, time, thing);
      }
    }
    for (const [id, { since, seconds, thing }] of wrong) {
      if (seconds < NOTICED) continue;
      const at = { time: start + since, sceneId: scene.id };
      const line = clips.find((c) => c.clip.id === id)?.clip;
      if (line?.type === 'dialogue') {
        found.push({ id, text: `${nameOf(p, line.elementId) || 'Someone'} speaks while out of the picture`, why: 'The voice comes from nobody we can see.', at: { ...at, clipId: id } });
      } else if (thing) {
        const view = common(views.get(spotOf(thing))!);
        const fits = view.right - view.left >= thing.width && view.bottom - view.top >= thing.height;
        found.push({
          id: `${scene.id}/${id}`, text: `${thing.name || 'Something'} is cut off at the edge`, why: `In “${scene.title}”, part of it is outside the picture.`,
          at: { ...at, elementId: id }, ...(fits ? { fix: { label: 'Move it in', change: bringIn(scene.id, since, thing, view) } } : {}),
        });
      }
    }
  }
  return found.sort((a, b) => a.at.time - b.at.time);
}

/** `voiceOf` looks up what a service says about a voice, when that is known. */
export function readyFindings(p: Project, voiceOf: (choice: AiChoice) => VoiceInfo | undefined = () => undefined): Finding[] {
  const language = p.activeLanguage;
  const { scenes } = layoutProject(p);
  const found: Finding[] = [];

  const untranslated = linesToTranslate(p, language);
  const all = allLines(p);
  const isEmpty = (text: string | undefined) => !text?.trim() || text.trim() === NEW_LINE;
  const empty = all.filter(({ clip }) => isEmpty(clip.versions[language]?.text) && !untranslated.some((l) => l.clip === clip));
  const toVoice = linesToVoice(p).filter(({ clip }) => !isEmpty(clip.versions[language].text));
  const silent = toVoice.filter(({ clip }) => !clip.versions[language].take).length;
  const changed = toVoice.length - silent;
  if (untranslated.length > 0) found.push({ id: 'untranslated', text: `${lines(untranslated.length)} not translated into ${languageName(language)}`, why: 'The original is spoken or shown there instead.', voices: 'Translate' });
  if (silent > 0) found.push({ id: 'silent', text: `${lines(silent)} without a voice`, why: 'They will be silent.', voices: 'Make voices' });
  if (changed > 0) found.push({ id: 'changed', text: `${lines(changed)} with changed words`, why: 'The voice still says the old ones.', voices: 'Make voices' });

  for (const { scene, clip } of empty) {
    const placed = scenes.find((s) => s.scene.id === scene.id)!;
    const at = placed.clips.find((c) => c.clip.id === clip.id)?.start ?? 0;
    found.push({
      id: `empty/${clip.id}`, text: `An empty line from ${nameOf(p, clip.elementId) || 'someone'} in “${scene.title}”`, why: 'Nothing was written in it, so it only adds a pause.',
      at: { time: placed.start + at, sceneId: scene.id, clipId: clip.id }, fix: { label: 'Delete it', change: (x) => removeClip(x, scene.id, clip.id) },
    });
  }

  const unmade = artToMake(p).filter((e) => !isMade(e));
  const things = unmade.filter((e) => e.kind === 'thing').map((e) => e.name);
  const pictures = unmade.filter((e) => e.kind === 'picture').map((e) => e.name);
  const places = placesOf(p).filter((x) => !x.painted).map((x) => x.place.name);
  if (things.length > 0) found.push({ id: 'things', text: `Not made yet: ${list(things)}`, why: 'A labelled box is shown instead.', voices: 'Make them' });
  const clothes = clothesToDraw(p).map((c) => `${c.character.name || 'Someone'}’s ${c.slot}`);
  if (clothes.length > 0) found.push({ id: 'clothes', text: `Not drawn yet: ${list(clothes)}`, why: 'They wear something plain instead.', voices: 'Draw it' });
  if (pictures.length > 0) found.push({ id: 'pictures', text: `Not painted yet: ${list(pictures)}`, why: 'A labelled box is shown instead.', voices: 'Make them' });
  if (places.length > 0) found.push({ id: 'places', text: `Background not painted yet: ${list(places)}`, why: 'A ready-made one is shown, which may not fit.', voices: 'Paint it' });

  for (const { scene, start, clips } of scenes) {
    for (const { elementId, facing } of scene.placed) {
      const turn = clips.find(({ clip }) => clip.type === 'action' && clip.elementId === elementId && clip.action === 'turn' && clip.facing === 'viewer');
      const person = findElement(p, elementId);
      if (person?.kind !== 'character' || canFaceUs(person) || (facing !== 'viewer' && !turn) || found.some((f) => f.id === `front/${elementId}`)) continue;
      found.push({
        id: `front/${elementId}`, text: `${person.name || 'Someone'} cannot look at us yet`, why: 'What they wear is only drawn from the side, so they are seen from the side. One request for each draws the front.',
        at: { time: start + (facing === 'viewer' ? 0 : turn!.start), sceneId: scene.id, elementId },
      });
    }
  }

  if (p.shape === 'vertical' && !p.captions && all.length > 0) {
    found.push({ id: 'captions', text: 'No captions', why: 'Many people watch Shorts without sound.', fix: { label: 'Add captions', change: (x) => ({ ...x, captions: 'outline' }) } });
  }
  if (p.evenSound === undefined && all.some(({ clip }) => clip.versions[language]?.take)) {
    found.push({
      id: 'sound', text: 'The voices are not evened out', why: p.music ? 'Some may be louder than others, and the music may cover them.' : 'Some may be louder than others.',
      fix: { label: 'Even them out', change: (x) => ({ ...x, evenSound: true }) },
    });
  }

  for (const id of new Set(all.map(({ clip }) => clip.elementId))) {
    const speaker = findElement(p, id);
    if (!speaker || !isSpeaker(speaker)) continue;
    const spoken = voiceOf(voiceFor(p, speaker))?.language;
    if (spoken === undefined || base(spoken) === base(language)) continue;
    found.push({
      id: `voice/${id}`, text: `${speaker.name || 'Someone'} has ${aOrAn(languageName(base(spoken)))} voice`, why: `The lines are in ${languageName(language)}, so they may be spoken with an accent.`, voices: 'Choose a voice',
    });
  }
  return [...found, ...outOfView(p)];
}
