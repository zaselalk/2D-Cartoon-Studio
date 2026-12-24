/**
 * Brings projects saved by earlier versions up to date. It works on plain data,
 * before the schema check, and leaves the result for that check to judge.
 */
import { SCHEMA_VERSION } from './schema.ts';

type Data = Record<string, any>;

const isData = (value: unknown): value is Data => typeof value === 'object' && value !== null && !Array.isArray(value);
const list = (value: unknown): Data[] => (Array.isArray(value) ? value.filter(isData) : []);

const READY_MADE: Record<string, string> = { street: 'Street, day', night: 'Street, night', room: 'Room' };

/** Renames a key without touching the rest. */
function renamed(data: Data, from: string, to: string): Data {
  if (!(from in data)) return data;
  const { [from]: value, ...rest } = data;
  return { ...rest, [to]: value };
}

/** Version 1 knew only characters, and every scene had a background of its own. */
function toElements(old: Data): Data {
  const { characters, scenes, story, ...rest } = old;
  const taken = new Set([...list(characters), ...list(scenes), ...list(old.assets)].map((x) => x.id));
  const places = new Map<string, Data>();
  const placeOf = (scene: Data): string => {
    const about = typeof scene.place === 'string' ? scene.place.trim() : '';
    // Scenes that looked the same and were described the same share one place.
    const key = JSON.stringify([about, scene.background]);
    const known = places.get(key);
    if (known) return known.id;
    let n = places.size + 1;
    while (taken.has(`place-${n}`)) n += 1;
    taken.add(`place-${n}`);
    const { background } = scene;
    const name = about ? scene.title : READY_MADE[background?.name] ?? scene.title;
    places.set(key, {
      id: `place-${n}`, kind: 'place', name: String(name || `Place ${n}`).slice(0, 80), ...(about ? { about } : {}), base: background, pieces: [],
    });
    return `place-${n}`;
  };
  const newScenes = list(scenes).map((scene) => {
    const { background: _b, place: _p, cast, clips, ...kept } = scene;
    return {
      ...kept,
      placeId: placeOf(scene),
      placed: list(cast).map((c) => renamed(c, 'characterId', 'elementId')),
      clips: list(clips).map((c) => renamed(c, 'characterId', 'elementId')),
    };
  });
  const about = new Map(list(story?.script?.characters).map((c) => [c.id, c.about]));
  return {
    ...rest,
    version: 2,
    elements: [
      ...list(characters).map((c) => ({ ...c, kind: 'character', ...(about.get(c.id) ? { about: about.get(c.id) } : {}) })),
      ...places.values(),
    ],
    scenes: newScenes,
    ...(story ? {
      story: isData(story.script) ? {
        ...story,
        script: {
          ...story.script,
          scenes: list(story.script.scenes).map((s) => ({ ...s, lines: list(s.lines).map((l) => renamed(l, 'characterId', 'elementId')) })),
        },
      } : story,
    } : {}),
  };
}

export const isOutdated = (data: unknown): boolean => isData(data) && typeof data.version === 'number' && data.version < SCHEMA_VERSION;

export function migrate(data: unknown): unknown {
  if (!isData(data)) return data;
  return data.version === 1 ? toElements(data) : data;
}
