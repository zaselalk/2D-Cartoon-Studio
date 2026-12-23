/** Turns what AI answers into project content, forgiving whatever a model gets slightly wrong. */
import type { Place, SceneReply, ScriptReply, StoryboardReply, StoryInput } from '../ai/replies';
import { canFollow, STAGE_RANGE } from './edit';
import { clipDuration, estimateSpeech, layoutScene } from './layout';
import type { Character, Clip, ClipOf, Look, Project, Scene, Script, Story } from './schema';
import { makeCharacter, newId, UNTITLED } from './templates';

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
    const at = spoken.findIndex((l) => l.characterId === characterId && l.text === text);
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
          return who ? [{ id: reuse(who.id, text), characterId: who.id, text }] : [];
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
      title: s.title, place: s.place, lines: spokenLines(s).map((l) => ({ character: name(l.characterId), text: l.text })),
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
function spreadOut(shape: Project['shape'], cast: Scene['cast']): Scene['cast'] {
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
  p: Project, script: Script, written: Script['scenes'][number], reply: StoryboardReply['scenes'][number], first: boolean,
): Scene {
  const idOf = (name: string | null) => (name === null ? undefined : script.characters.find((c) => same(c.name, name))?.id);
  const before = p.scenes.find((s) => s.id === written.id);
  const lines = spokenLines(written);

  const cast: Scene['cast'] = [];
  for (const { character, place, facing } of reply.cast) {
    const characterId = idOf(character);
    if (characterId && !cast.some((c) => c.characterId === characterId)) cast.push({ characterId, x: placeToX(p.shape, place), facing });
  }
  // Whoever speaks has to be there, whether or not the director thought of them.
  for (const { characterId } of lines) {
    if (!cast.some((c) => c.characterId === characterId)) cast.push({ characterId, x: placeToX(p.shape, 'center'), facing: 'left' });
  }
  const present = (id: string | undefined): id is string => cast.some((c) => c.characterId === id);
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
      id: line.id, type: 'dialogue', characterId: line.characterId,
      start: i === 0 ? { at: pause } : { at: pause, line: lines[i - 1].id, edge: 'end' },
      versions: { ...old?.versions, [language]: { ...old?.versions[language], text: line.text } },
    });
    if (!plan) return;
    const duration = round(estimateSpeech(line.text));
    if (plan.expression !== 'neutral') {
      clips.push({
        id: newId(), type: 'expression', characterId: line.characterId, expression: plan.expression, start: { at: 0, line: line.id }, duration: round(duration + 0.4),
      });
    }
    if (plan.shot) {
      const target = plan.shot === 'wide' ? undefined : [idOf(plan.shotOn), line.characterId].find(present);
      clips.push({
        id: newId(), type: 'camera', shot: plan.shot, ...(target ? { target } : wide), start: { at: 0, line: line.id }, duration, ease: 0,
      });
    }
  });

  const standing = new Map(cast.map((c) => [c.characterId, c.x]));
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
      id: newId(), type: 'action', characterId, action, start: withLine(line, delay), duration: round(duration),
      ...(toX === undefined ? {} : { toX }), ...(action === 'turn' ? { facing: facing! } : {}),
    });
  }
  for (const { character, expression, line, delay, seconds } of reply.reactions) {
    const characterId = idOf(character);
    if (present(characterId)) {
      clips.push({ id: newId(), type: 'expression', characterId, expression, start: withLine(line, delay), duration: round(clamp(seconds, 0.4, 12)) });
    }
  }

  return {
    id: written.id, title: written.title, place: written.place,
    background: before?.background.kind === 'image' && before.place === written.place ? before.background : { kind: 'builtin', name: reply.backdrop },
    cast: spreadOut(p.shape, cast), clips, duration: null, transition: first ? 'cut' : reply.transition,
  };
}

/** Replaces the cartoon's scenes and characters with the staged script. Voices and paintings that still fit are kept. */
export function applyStoryboard(p: Project, reply: StoryboardReply): Project {
  const script = p.story?.script;
  if (!script) return p;
  const scenes = script.scenes.flatMap((written, i) => (reply.scenes[i] ? [stageScene(p, script, written, reply.scenes[i], i === 0)] : []));
  if (scenes.length === 0) return p;
  const characters = script.characters.map(({ id, name, look }): Character => ({ ...p.characters.find((c) => c.id === id), id, name, look }));
  return { ...setStory(p, { step: 'storyboard' }), characters, scenes };
}

// --- One scene ---------------------------------------------------------------

/** A scene as AI reads and rewrites it. Sounds are left out: it could not hear them. */
export function describeScene(p: Project, scene: Scene): SceneReply {
  const name = (id: string | undefined) => p.characters.find((c) => c.id === id)?.name ?? null;
  const blank = { character: null, text: null, action: null, toX: null, facing: null, expression: null, shot: null, ease: null };
  return {
    title: scene.title || 'Scene',
    transition: scene.transition,
    cast: scene.cast.map((c) => ({ character: name(c.characterId) ?? '', x: c.x, facing: c.facing })),
    clips: scene.clips.flatMap((clip): SceneReply['clips'] => {
      if (clip.type === 'sound') return [];
      const { at, line, edge } = clip.start;
      const base = { ...blank, id: clip.id, at, anchor: line ?? null, edge: line === undefined ? null : edge ?? 'start' as const };
      switch (clip.type) {
        case 'dialogue': return [{
          ...base, type: clip.type, character: name(clip.characterId), duration: null, text: clip.versions[p.activeLanguage]?.text ?? '',
        }];
        case 'action': return [{
          ...base, type: clip.type, character: name(clip.characterId), duration: clip.duration, action: clip.action, toX: clip.toX ?? null, facing: clip.facing ?? null,
        }];
        case 'expression': return [{ ...base, type: clip.type, character: name(clip.characterId), duration: clip.duration, expression: clip.expression }];
        default: return [{ ...base, type: clip.type, character: name(clip.target), duration: clip.duration, shot: clip.shot, ease: clip.ease }];
      }
    }),
  };
}

export function applyScene(p: Project, sceneId: string, reply: SceneReply): Project {
  const scene = p.scenes.find((s) => s.id === sceneId);
  if (!scene) return p;
  const idOf = (name: string | null) => (name === null ? undefined : p.characters.find((c) => same(c.name, name))?.id);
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
      made = {
        ...base, type: 'camera', shot: clip.shot, duration, ease: round(clamp(clip.ease ?? 0, 0, duration)),
        ...(characterId ? { target: characterId } : {}), ...(x === undefined ? {} : { x }),
      };
    } else if (characterId && clip.type === 'dialogue' && clip.text?.trim()) {
      const versions = before?.type === 'dialogue' ? before.versions : {};
      // Another speaker needs another recording.
      const kept = before?.type === 'dialogue' && before.characterId !== characterId
        ? Object.fromEntries(Object.entries(versions).map(([l, { take: _, ...v }]) => [l, v])) : versions;
      made = {
        ...base, type: 'dialogue', characterId,
        versions: { ...kept, [p.activeLanguage]: { ...kept[p.activeLanguage], text: clip.text.slice(0, 2000) } },
      };
    } else if (characterId && clip.type === 'action' && clip.action) {
      const toX = clip.toX === null ? undefined : Math.round(clamp(clip.toX, -600, 2600));
      if (clip.action !== 'walkTo' || toX !== undefined) {
        made = {
          ...base, type: 'action', characterId, action: clip.action, duration,
          ...(clip.action === 'walkTo' ? { toX } : {}), ...(clip.action === 'turn' ? { facing: clip.facing ?? 'left' } : {}),
        };
      }
    } else if (characterId && clip.type === 'expression' && clip.expression) {
      made = { ...base, type: 'expression', characterId, expression: clip.expression, duration };
    }
    if (!made) return [];
    used.add(id);
    return [made];
  });

  const cast: Scene['cast'] = [];
  for (const { character, x, facing } of reply.cast) {
    const characterId = idOf(character);
    if (characterId && !cast.some((c) => c.characterId === characterId)) cast.push({ characterId, x: Math.round(clamp(x, -600, 2600)), facing });
  }
  for (const clip of clips) {
    if (!('characterId' in clip) || cast.some((c) => c.characterId === clip.characterId)) continue;
    cast.push(scene.cast.find((c) => c.characterId === clip.characterId) ?? { characterId: clip.characterId, x: MIDDLE, facing: 'left' });
  }
  clips = clips.map((c) => (c.type === 'camera' && c.target && !cast.some((x) => x.characterId === c.target) ? { ...c, target: undefined } : c));

  const sounds = scene.clips.filter((c) => c.type === 'sound').map((c) => {
    if (c.start.line === undefined || used.has(c.start.line)) return c;
    const at = layoutScene(scene, p.activeLanguage).clips.find((x) => x.clip.id === c.id)!.start;
    return { ...c, start: { at: round(at) } };
  });
  const next: Scene = { ...scene, title: reply.title.slice(0, 200), transition: reply.transition, cast, clips: [...clips, ...sounds] };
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
