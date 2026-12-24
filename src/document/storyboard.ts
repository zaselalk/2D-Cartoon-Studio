/** Turns what AI answers into project content, forgiving whatever a model gets slightly wrong. */
import type { Place, SceneReply, ScriptReply, StoryboardReply, StoryInput } from '../ai/replies';
import { canFollow, STAGE_RANGE } from './edit';
import { clipDuration, estimateSpeech, layoutScene } from './layout';
import { elementsOf, findElement, isSpeaker, speakersOf } from '../elements';
import type { Character, Clip, ClipOf, Element, Look, Placed, PlaceElement, Project, Scene, Script, Story } from './schema';
import { makeCharacter, makePlace, newId, UNTITLED } from './templates';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number) => Math.round(v * 1000) / 1000;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const setStory = (p: Project, change: Partial<Story>): Project => (p.story ? { ...p, story: { ...p.story, ...change } } : p);
export const setScript = (p: Project, change: (script: Script) => Script): Project =>
  (p.story?.script ? setStory(p, { script: change(p.story.script) }) : p);

// --- Script ------------------------------------------------------------------

const HEIGHTS = { child: 0.68, teen: 0.88, adult: 1 };

function lookFrom(reply: ScriptReply['characters'][number]): Look {
  const usual = makeCharacter('').look;
  const color = (value: string, fallback: string) => {
    const hex = value.trim().replace(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3').replace(/^#?/, '#').toLowerCase();
    return /^#[0-9a-f]{6}$/.test(hex) ? hex : fallback;
  };
  return {
    skin: color(reply.skin, usual.skin), hair: color(reply.hair, usual.hair), hairStyle: reply.hairStyle,
    top: color(reply.top, usual.top), bottom: color(reply.bottom, usual.bottom), shoes: color(reply.shoes, usual.shoes),
    build: reply.build, height: HEIGHTS[reply.age], glasses: reply.glasses, beard: reply.beard && reply.age === 'adult',
  };
}

/** People and lines that carry over from the script before keep their ids, and with them their voices. */
export function scriptFrom(reply: ScriptReply, before: Script | null): Script {
  const characters = reply.characters
    .filter((c, i, all) => all.findIndex((x) => same(x.name, c.name)) === i)
    .map((c) => ({
      id: before?.characters.find((x) => same(x.name, c.name))?.id ?? newId(),
      name: c.name.slice(0, 80), about: c.about.slice(0, 500), look: lookFrom(c),
    }));
  const spoken = before?.scenes.flatMap((s) => s.lines) ?? [];
  const reuse = (characterId: string, text: string) => {
    const at = spoken.findIndex((l) => l.elementId === characterId && l.text === text);
    return at < 0 ? newId() : spoken.splice(at, 1)[0].id;
  };
  const places = [...before?.scenes ?? []];
  return {
    title: reply.title.slice(0, 80),
    characters,
    scenes: reply.scenes.map((s) => {
      const place = s.place.slice(0, 1000);
      const at = places.findIndex((x) => x.place === place);
      return {
        id: at < 0 ? newId() : places.splice(at, 1)[0].id,
        title: s.title.slice(0, 200),
        place,
        lines: s.lines.flatMap((line) => {
          const who = characters.find((c) => same(c.name, line.character));
          const text = line.text.slice(0, 2000);
          return who ? [{ id: reuse(who.id, text), elementId: who.id, text }] : [];
        }),
      };
    }),
  };
}

/** A new script takes its title as the cartoon's name, unless the cartoon already has one. */
export function applyScript(p: Project, reply: ScriptReply, language: string): Project {
  const script = scriptFrom(reply, p.story?.script ?? null);
  return {
    ...setStory(p, { script, step: 'script' }),
    name: p.name === UNTITLED ? script.title : p.name,
    ...(p.languages[0] === language ? {} : { languages: [language, ...p.languages.filter((l) => l !== language)] }),
    activeLanguage: language,
  };
}

/** The script with names in place of ids, as AI reads it. */
export function plainScript(script: Script): Pick<StoryInput['storyboard'], 'characters' | 'scenes'> {
  const name = (id: string) => script.characters.find((c) => c.id === id)?.name ?? '';
  return {
    characters: script.characters.map(({ name: n, about }) => ({ name: n, about })),
    scenes: script.scenes.map((s) => ({
      title: s.title, place: s.place, lines: spokenLines(s).map((l) => ({ character: name(l.elementId), text: l.text })),
    })),
  };
}

/** Lines left empty in the script are not staged. */
export const spokenLines = (scene: Script['scenes'][number]) => scene.lines.filter((l) => l.text.trim());

export const scriptSeconds = (script: Script) =>
  script.scenes.reduce((sum, s) => sum + 1 + spokenLines(s).reduce((t, l) => t + estimateSpeech(l.text) + 0.4, 0), 0);

// --- Storyboard --------------------------------------------------------------

const ACROSS: Record<Project['shape'], number[]> = {
  vertical: [0.04, 0.27, 0.5, 0.73, 0.96],
  square: [0.04, 0.27, 0.5, 0.73, 0.96],
  widescreen: [0.15, 0.33, 0.5, 0.67, 0.85],
};
const MIDDLE = 960;
/** Far enough out that a wide shot of the middle does not show someone waiting to come in. */
const OFF_STAGE: Record<Project['shape'], number> = { vertical: 480, square: 580, widescreen: 1090 };
const CLOSEST = 110;
const UNITS_PER_SECOND = 330;

function placeToX(shape: Project['shape'], place: Place): number {
  if (place === 'off left') return MIDDLE - OFF_STAGE[shape];
  if (place === 'off right') return MIDDLE + OFF_STAGE[shape];
  const [min, max] = STAGE_RANGE[shape];
  const at = ACROSS[shape][(['far left', 'left', 'center', 'right', 'far right'] as Place[]).indexOf(place)];
  return Math.round(min + (max - min) * at);
}
const isOff = (place: Place | null) => place === 'off left' || place === 'off right';

/** Moves people apart when several were put on the same spot. */
function spreadOut(shape: Project['shape'], cast: Placed[]): Placed[] {
  const [min, max] = STAGE_RANGE[shape];
  const inView = cast.filter((c) => c.x >= min && c.x <= max).sort((a, b) => a.x - b.x);
  if (inView.every((c, i) => i === 0 || c.x - inView[i - 1].x >= CLOSEST)) return cast;
  const gap = (max - min) / inView.length;
  return cast.map((c) => {
    const at = inView.indexOf(c);
    return at < 0 ? c : { ...c, x: Math.round(min + gap * (at + 0.5)) };
  });
}

function stageScene(
  p: Project, script: Script, written: Script['scenes'][number], reply: StoryboardReply['scenes'][number], first: boolean, placeId: string,
): Scene {
  const idOf = (name: string | null) => (name === null ? undefined : script.characters.find((c) => same(c.name, name))?.id);
  const before = p.scenes.find((s) => s.id === written.id);
  const lines = spokenLines(written);

  const cast: Placed[] = [];
  for (const { character, place, facing } of reply.cast) {
    const characterId = idOf(character);
    if (characterId && !cast.some((c) => c.elementId === characterId)) cast.push({ elementId: characterId, x: placeToX(p.shape, place), facing });
  }
  // Whoever speaks has to be there, whether or not the director thought of them.
  for (const { elementId: characterId } of lines) {
    if (!cast.some((c) => c.elementId === characterId)) cast.push({ elementId: characterId, x: placeToX(p.shape, 'center'), facing: 'left' });
  }
  const present = (id: string | undefined): id is string => cast.some((c) => c.elementId === id);
  const usesWings = reply.cast.some((c) => isOff(c.place)) || reply.actions.some((a) => a.action === 'walkTo' && isOff(a.to));
  /** With someone waiting out of view, a shot of everyone would swing over to look for them. */
  const wide = usesWings ? { x: MIDDLE } : {};

  const clips: Clip[] = [];
  const withLine = (n: number, delay: number): Clip['start'] => {
    const line = lines[Math.round(n) - 1];
    const at = round(clamp(delay, 0, 30));
    return line ? { at, line: line.id } : { at };
  };

  clips.push({ id: newId(), type: 'camera', shot: 'wide', ...wide, start: { at: 0 }, duration: 1.5, ease: 0 });
  lines.forEach((line, i) => {
    const plan = reply.lines.find((l) => Math.round(l.line) === i + 1);
    const pause = round(clamp(plan?.pause ?? 0.3, 0, 8));
    const old = p.scenes.flatMap((s) => s.clips).find((c): c is ClipOf<'dialogue'> => c.type === 'dialogue' && c.id === line.id);
    const language = p.languages[0];
    clips.push({
      id: line.id, type: 'dialogue', elementId: line.elementId,
      start: i === 0 ? { at: pause } : { at: pause, line: lines[i - 1].id, edge: 'end' },
      versions: { ...old?.versions, [language]: { ...old?.versions[language], text: line.text } },
    });
    if (!plan) return;
    const duration = round(estimateSpeech(line.text));
    if (plan.expression !== 'neutral') {
      clips.push({
        id: newId(), type: 'expression', elementId: line.elementId, expression: plan.expression, start: { at: 0, line: line.id }, duration: round(duration + 0.4),
      });
    }
    if (plan.shot) {
      const target = plan.shot === 'wide' ? undefined : [idOf(plan.shotOn), line.elementId].find(present);
      clips.push({
        id: newId(), type: 'camera', shot: plan.shot, ...(target ? { target } : wide), start: { at: 0, line: line.id }, duration, ease: 0,
      });
    }
  });

  const standing = new Map(cast.map((c) => [c.elementId, c.x]));
  for (const { character, action, line, delay, seconds, to, facing } of reply.actions) {
    const characterId = idOf(character);
    if (!present(characterId) || (action === 'walkTo' && !to) || (action === 'turn' && !facing)) continue;
    let duration = clamp(seconds, 0.4, 12);
    const toX = action === 'walkTo' ? placeToX(p.shape, to!) : undefined;
    if (toX !== undefined) {
      duration = Math.max(duration, Math.abs(toX - standing.get(characterId)!) / UNITS_PER_SECOND);
      standing.set(characterId, toX);
    }
    clips.push({
      id: newId(), type: 'action', elementId: characterId, action, start: withLine(line, delay), duration: round(duration),
      ...(toX === undefined ? {} : { toX }), ...(action === 'turn' ? { facing: facing! } : {}),
    });
  }
  for (const { character, expression, line, delay, seconds } of reply.reactions) {
    const characterId = idOf(character);
    if (present(characterId)) {
      clips.push({ id: newId(), type: 'expression', elementId: characterId, expression, start: withLine(line, delay), duration: round(clamp(seconds, 0.4, 12)) });
    }
  }

  const others = before && besidesPeople(p, before);
  const next: Scene = {
    id: written.id, title: written.title, placeId, ...(before?.pieces && before.placeId === placeId ? { pieces: before.pieces } : {}),
    placed: [...spreadOut(p.shape, cast), ...others?.placed ?? []], clips, duration: null, transition: first ? 'cut' : reply.transition,
  };
  return others ? { ...next, clips: [...clips, ...keptClips(p, before, others.clips, new Set(clips.map((c) => c.id)))] } : next;
}

/** Things, pictures and words in a scene, which AI is not asked about yet and so must not lose. */
function besidesPeople(p: Project, scene: Scene): { placed: Placed[]; clips: Clip[] } {
  const isOther = (id: string) => {
    const element = findElement(p, id);
    return !!element && element.kind !== 'character' && !isSpeaker(element);
  };
  return { placed: scene.placed.filter((c) => isOther(c.elementId)), clips: scene.clips.filter((c) => 'elementId' in c && isOther(c.elementId)) };
}

/** Clips that stay as they are when the rest of a scene is rewritten. Those tied to a line that is gone keep their time. */
function keptClips(p: Project, before: Scene, clips: Clip[], present: ReadonlySet<string>): Clip[] {
  return clips.map((c) => {
    if (c.start.line === undefined || present.has(c.start.line)) return c;
    return { ...c, start: { at: round(layoutScene(before, p.activeLanguage).clips.find((x) => x.clip.id === c.id)!.start) } };
  });
}

/** Replaces the cartoon's scenes and characters with the staged script. Voices and paintings that still fit are kept. */
export function applyStoryboard(p: Project, reply: StoryboardReply): Project {
  const script = p.story?.script;
  if (!script) return p;
  const known = elementsOf(p, 'place');
  /** By description: scenes set in the same place share it. */
  const places = new Map<string, PlaceElement>();
  const scenes = script.scenes.flatMap((written, i) => {
    const directions = reply.scenes[i];
    if (!directions) return [];
    const about = written.place.trim();
    // Scenes that say nothing about their place have nothing to share.
    const key = about || written.id;
    let place = places.get(key);
    if (!place) {
      const before = about ? known.find((e) => e.about?.trim() === about) : undefined;
      const readyMade = makePlace(directions.backdrop, written.title.slice(0, 80) || undefined);
      place = !before ? { ...readyMade, about: written.place } : before.base.kind === 'builtin' ? { ...before, base: readyMade.base } : before;
      places.set(key, place);
    }
    return [stageScene(p, script, written, directions, i === 0, place.id)];
  });
  if (scenes.length === 0) return p;
  const characters = script.characters.map(({ id, name, about, look }): Character => {
    const before = findElement(p, id);
    return { ...(before?.kind === 'character' ? before : {}), id, kind: 'character', name, look, ...(about ? { about } : {}) };
  });
  // Backgrounds that no scene uses any more go; ones that were waiting to be used stay.
  const used = new Set(p.scenes.map((s) => s.placeId));
  const staged = [...places.values()];
  const others = p.elements.filter((e) => e.kind !== 'character' && !staged.some((x) => x.id === e.id) && !(e.kind === 'place' && used.has(e.id)));
  const elements: Element[] = [...characters, ...others, ...staged];
  return { ...setStory(p, { step: 'storyboard' }), elements, scenes };
}

// --- One scene ---------------------------------------------------------------

/** A scene as AI reads and rewrites it. Sounds, things, pictures and words are left out; `applyScene` keeps them. */
export function describeScene(p: Project, scene: Scene): SceneReply {
  const name = (id: string | undefined) => speakersOf(p).find((c) => c.id === id)?.name ?? null;
  const blank = { character: null, text: null, action: null, toX: null, facing: null, expression: null, shot: null, ease: null };
  return {
    title: scene.title || 'Scene',
    transition: scene.transition,
    cast: scene.placed.flatMap((c) => {
      const character = name(c.elementId);
      return character === null ? [] : [{ character, x: c.x, facing: c.facing }];
    }),
    clips: scene.clips.flatMap((clip): SceneReply['clips'] => {
      if (clip.type === 'sound' || clip.type === 'show' || clip.type === 'move') return [];
      const { at, line, edge } = clip.start;
      const base = { ...blank, id: clip.id, at, anchor: line ?? null, edge: line === undefined ? null : edge ?? 'start' as const };
      switch (clip.type) {
        case 'dialogue': return [{
          ...base, type: clip.type, character: name(clip.elementId), duration: null, text: clip.versions[p.activeLanguage]?.text ?? '',
        }];
        case 'action': return [{
          ...base, type: clip.type, character: name(clip.elementId), duration: clip.duration, action: clip.action, toX: clip.toX ?? null, facing: clip.facing ?? null,
        }];
        case 'expression': return [{ ...base, type: clip.type, character: name(clip.elementId), duration: clip.duration, expression: clip.expression }];
        default: return [{ ...base, type: clip.type, character: name(clip.target), duration: clip.duration, shot: clip.shot, ease: clip.ease }];
      }
    }),
  };
}

export function applyScene(p: Project, sceneId: string, reply: SceneReply): Project {
  const scene = p.scenes.find((s) => s.id === sceneId);
  if (!scene) return p;
  const idOf = (name: string | null) => (name === null ? undefined : speakersOf(p).find((c) => same(c.name, name))?.id);
  const isPerson = (id: string) => findElement(p, id)?.kind === 'character';
  const others = besidesPeople(p, scene);
  const old = new Map(scene.clips.map((c) => [c.id, c]));
  /** The ids AI made up become ids of our own. */
  const ids = new Map<string, string>();
  for (const { id, type } of reply.clips) if (!ids.has(id)) ids.set(id, old.get(id)?.type === type ? id : newId());
  const used = new Set<string>();

  let clips = reply.clips.flatMap((clip): Clip[] => {
    const id = ids.get(clip.id)!;
    if (used.has(id)) return [];
    const before = old.get(id);
    const characterId = idOf(clip.character);
    const start: Clip['start'] = { at: round(clamp(clip.at, -600, 600)) };
    const line = clip.anchor === null ? undefined : ids.get(clip.anchor);
    if (line !== undefined && line !== id && reply.clips.some((c) => c.type === 'dialogue' && c.id === clip.anchor)) {
      start.line = line;
      if (clip.edge === 'end') start.edge = 'end';
    } else start.at = Math.max(0, start.at);
    const duration = round(clamp(clip.duration ?? (before && 'duration' in before ? before.duration : 2), 0.1, 600));
    const base = { id, start };
    let made: Clip | null = null;
    if (clip.type === 'camera' && clip.shot) {
      const x = before?.type === 'camera' && !before.target && !characterId ? before.x : undefined;
      // AI does not see things, so a shot of one comes back as a shot of nobody.
      const target = characterId ?? (before?.type === 'camera' && before.target && !isPerson(before.target) ? before.target : undefined);
      made = {
        ...base, type: 'camera', shot: clip.shot, duration, ease: round(clamp(clip.ease ?? 0, 0, duration)),
        ...(target ? { target } : {}), ...(x === undefined ? {} : { x }),
      };
    } else if (characterId && clip.type === 'dialogue' && clip.text?.trim()) {
      const versions = before?.type === 'dialogue' ? before.versions : {};
      // Another speaker needs another recording.
      const kept = before?.type === 'dialogue' && before.elementId !== characterId
        ? Object.fromEntries(Object.entries(versions).map(([l, { take: _, ...v }]) => [l, v])) : versions;
      made = {
        ...base, type: 'dialogue', elementId: characterId,
        versions: { ...kept, [p.activeLanguage]: { ...kept[p.activeLanguage], text: clip.text.slice(0, 2000) } },
      };
    } else if (characterId && isPerson(characterId) && clip.type === 'action' && clip.action) {
      const toX = clip.toX === null ? undefined : Math.round(clamp(clip.toX, -600, 2600));
      if (clip.action !== 'walkTo' || toX !== undefined) {
        made = {
          ...base, type: 'action', elementId: characterId, action: clip.action, duration,
          ...(clip.action === 'walkTo' ? { toX } : {}), ...(clip.action === 'turn' ? { facing: clip.facing ?? 'left' } : {}),
        };
      }
    } else if (characterId && isPerson(characterId) && clip.type === 'expression' && clip.expression) {
      made = { ...base, type: 'expression', elementId: characterId, expression: clip.expression, duration };
    }
    if (!made) return [];
    used.add(id);
    return [made];
  });

  const cast: Placed[] = [];
  for (const { character, x, facing } of reply.cast) {
    const characterId = idOf(character);
    if (characterId && isPerson(characterId) && !cast.some((c) => c.elementId === characterId)) cast.push({ elementId: characterId, x: Math.round(clamp(x, -600, 2600)), facing });
  }
  for (const clip of clips) {
    if (!('elementId' in clip) || !isPerson(clip.elementId) || cast.some((c) => c.elementId === clip.elementId)) continue;
    cast.push(scene.placed.find((c) => c.elementId === clip.elementId) ?? { elementId: clip.elementId, x: MIDDLE, facing: 'left' });
  }
  const placed = [...cast, ...others.placed];
  clips = clips.map((c) => (c.type === 'camera' && c.target && !placed.some((x) => x.elementId === c.target) ? { ...c, target: undefined } : c));

  const kept = keptClips(p, scene, scene.clips.filter((c) => c.type === 'sound' || others.clips.includes(c)), used);
  const next: Scene = { ...scene, title: reply.title.slice(0, 200), transition: reply.transition, placed, clips: [...clips, ...kept] };
  // Lines that wait for each other in a circle go by plain scene time instead.
  for (const clip of next.clips) {
    if (clip.start.line !== undefined && !canFollow(next, clip.id, clip.start.line)) {
      next.clips = next.clips.map((c) => (c === clip ? { ...c, start: { at: Math.max(0, c.start.at) } } : c));
    }
  }
  if (next.duration !== null) {
    // A fixed length should not cut off what was just added.
    const end = Math.max(...layoutScene({ ...next, duration: null }, p.activeLanguage).clips.map((c) => c.start + clipDuration(c.clip, p.activeLanguage)), 0);
    if (end > next.duration) next.duration = round(Math.min(600, end + 0.4));
  }
  return { ...p, scenes: p.scenes.map((s) => (s.id === sceneId ? next : s)) };
}
