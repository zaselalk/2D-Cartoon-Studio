/** Voices, mouth shapes, translations and paintings: what AI adds to scenes that already exist. */
import { elementsOf, findElement, nameOf } from '../elements';
import { addAsset, remembered, updateElement, updateScene } from './edit';
import { groundLine, guideLines, viewOfPlace, viewOfThing } from './guide';
import type { Asset, Character, ClipOf, ElementOf, MouthShape, PlaceElement, Project, Scene } from './schema';
import { PLACE_VIEW_WORDS, THING_VIEW_WORDS } from './views';

type Line = ClipOf<'dialogue'>;
type Take = NonNullable<Line['versions'][string]['take']>;

export interface PlacedLine { scene: Scene; clip: Line }

export const allLines = (p: Project): PlacedLine[] =>
  p.scenes.flatMap((scene) => scene.clips.filter((c): c is Line => c.type === 'dialogue').map((clip) => ({ scene, clip })));

export function updateLine(p: Project, sceneId: string, clipId: string, change: (clip: Line) => Line): Project {
  return updateScene(p, sceneId, (scene) => {
    const clips = scene.clips.map((c) => (c.id === clipId && c.type === 'dialogue' ? change(c) : c));
    return clips.some((c, i) => c !== scene.clips[i]) ? { ...scene, clips } : scene;
  });
}

// --- Voices ------------------------------------------------------------------

/** Lines whose voice is missing, or was made for other words, in the active language. */
export const linesToVoice = (p: Project): PlacedLine[] => allLines(p).filter(({ clip }) => {
  const version = clip.versions[p.activeLanguage];
  return !!version?.text.trim() && version.take?.text !== version.text;
});

export function setTake(p: Project, sceneId: string, clipId: string, language: string, asset: Asset, take: Take): Project {
  return updateLine(addAsset(p, asset), sceneId, clipId, (clip) => (
    clip.versions[language] ? { ...clip, versions: { ...clip.versions, [language]: { ...clip.versions[language], take } } } : clip));
}

// --- Mouths ------------------------------------------------------------------

type Mouth = Take['mouth'];
/** The shape showing at a time in the take. -1 is before the first one. */
export const mouthIndex = (mouth: Mouth, t: number) => mouth.findLastIndex((m) => m.t <= t + 1e-6);

export function editMouth(p: Project, sceneId: string, clipId: string, change: (mouth: Mouth, duration: number) => Mouth): Project {
  const language = p.activeLanguage;
  return updateLine(p, sceneId, clipId, (clip) => {
    const version = clip.versions[language];
    if (!version?.take) return clip;
    const mouth = change(version.take.mouth, version.take.duration);
    return mouth === version.take.mouth ? clip : { ...clip, versions: { ...clip.versions, [language]: { ...version, take: { ...version.take, mouth } } } };
  });
}

const SHORTEST = 0.03;
const round = (v: number) => Math.round(v * 1000) / 1000;

export const shapeAt = (t: number, shape: MouthShape) => (mouth: Mouth): Mouth => {
  const at = mouthIndex(mouth, t);
  if (at < 0) return [{ t: 0, shape }, ...mouth];
  return mouth[at].shape === shape ? mouth : mouth.with(at, { ...mouth[at], shape });
};

/** Cuts the shape at a time in two, so that one part can change. */
export const splitMouth = (t: number) => (mouth: Mouth, duration: number): Mouth => {
  const at = mouthIndex(mouth, t);
  if (at < 0 || t - mouth[at].t < SHORTEST || (mouth[at + 1]?.t ?? duration) - t < SHORTEST) return mouth;
  return mouth.toSpliced(at + 1, 0, { t: round(t), shape: mouth[at].shape });
};

/** Moves the moment a shape begins, as far as its neighbours allow. */
export const moveMouth = (index: number, t: number) => (mouth: Mouth, duration: number): Mouth => {
  const min = (mouth[index - 1]?.t ?? -SHORTEST) + SHORTEST;
  const max = (mouth[index + 1]?.t ?? duration) - SHORTEST;
  if (!mouth[index] || max < min) return mouth;
  return mouth.with(index, { ...mouth[index], t: round(Math.min(max, Math.max(min, t))) });
};

// --- Languages ---------------------------------------------------------------

/** The first language is the one the cartoon was written in; the others are translated from it. */
export const originalLanguage = (p: Project) => p.languages[0];

/** Whether words were never translated, or have changed since. */
const isWaiting = (versions: Record<string, { text: string; source?: string } | undefined>, from: string, to: string): boolean => {
  const source = versions[from]?.text.trim();
  const version = versions[to];
  return to !== from && !!source && (!version?.text.trim() || (version.source !== undefined && version.source.trim() !== source));
};

export const linesToTranslate = (p: Project, to: string): PlacedLine[] =>
  allLines(p).filter(({ clip }) => isWaiting(clip.versions, originalLanguage(p), to));
/** Words shown on screen. */
export const wordsToTranslate = (p: Project, to: string): ElementOf<'text'>[] =>
  elementsOf(p, 'text').filter(({ versions }) => isWaiting(versions, originalLanguage(p), to));

export function applyTranslation(p: Project, to: string, lines: { id: string; source: string; text: string }[]): Project {
  const byId = new Map(lines.map((l) => [l.id, l]));
  return {
    ...p,
    elements: p.elements.map((e) => {
      const line = e.kind === 'text' ? byId.get(e.id) : undefined;
      return e.kind === 'text' && line ? { ...e, versions: { ...e.versions, [to]: { text: line.text.slice(0, 300), source: line.source } } } : e;
    }),
    scenes: p.scenes.map((scene) => ({
      ...scene,
      clips: scene.clips.map((clip) => {
        const line = clip.type === 'dialogue' ? byId.get(clip.id) : undefined;
        if (clip.type !== 'dialogue' || !line) return clip;
        return { ...clip, versions: { ...clip.versions, [to]: { ...clip.versions[to], text: line.text.slice(0, 2000), source: line.source } } };
      }),
    })),
  };
}

export const showLanguage = (p: Project, language: string): Project => (p.activeLanguage === language ? p : { ...p, activeLanguage: language });
export const addLanguage = (p: Project, language: string): Project =>
  (p.languages.includes(language) ? p : { ...p, languages: [...p.languages, language] });

/** Forgets a translation and its voices. The original language stays. */
export function removeLanguage(p: Project, language: string): Project {
  if (language === originalLanguage(p) || !p.languages.includes(language)) return p;
  const without = <T,>({ [language]: _, ...versions }: Record<string, T>): Record<string, T> => versions;
  return {
    ...p,
    elements: p.elements.map((e) => (e.kind === 'text' && e.versions[language] ? { ...e, versions: without(e.versions) } : e)),
    languages: p.languages.filter((l) => l !== language),
    activeLanguage: p.activeLanguage === language ? originalLanguage(p) : p.activeLanguage,
    scenes: p.scenes.map((scene) => ({
      ...scene,
      clips: scene.clips.map((clip) => {
        return clip.type === 'dialogue' && clip.versions[language] ? { ...clip, versions: without(clip.versions) } : clip;
      }),
    })),
  };
}

// --- Backgrounds -------------------------------------------------------------

/** Where the floor usually is, as a fraction down the picture. */
export const usualGround = (shape: Project['shape']) => (shape === 'widescreen' ? 0.82 : 0.72);

export interface PlaceToPaint { place: PlaceElement; scenes: Scene[]; painted: boolean }

/** One from the library that has to be different is not painted until it is. */
export const isPainted = (place: PlaceElement): boolean => place.base.kind === 'image' && !place.change?.trim();
/** The places scenes are set in that say what they look like. */
export const placesOf = (p: Project): PlaceToPaint[] => elementsOf(p, 'place').flatMap((place) => {
  const scenes = p.scenes.filter((s) => s.placeId === place.id);
  return place.about?.trim() && scenes.length > 0 ? [{ place, scenes, painted: isPainted(place) }] : [];
});

/** Pieces are made on their own and put in front, so the painting behind them must not have them too. */
function apart(p: Project, place: PlaceElement | undefined): string {
  const names = [...new Set((place?.pieces ?? []).map((x) => nameOf(p, x.elementId)).filter(Boolean))];
  return names.length ? `Leave these out completely, because they are added later: ${names.join(', ')}. Paint only what is behind and around them. ` : '';
}

// --- Clothes -----------------------------------------------------------------

export interface Clothes { character: Character; slot: 'hat' | 'top'; words: string; made: boolean }
/** Those that are described but not drawn yet. */
export const clothesToDraw = (p: Project): Clothes[] => clothesOf(p).filter((c) => !c.made && c.words.trim());
/** Hats and tops that the script gives the people in the scenes. */
export const clothesOf = (p: Project): Clothes[] => {
  const seen = new Set(p.scenes.flatMap((s) => s.placed.map((c) => c.elementId)));
  return elementsOf(p, 'character').filter((e) => seen.has(e.id)).flatMap((character) => (['top', 'hat'] as const).flatMap((slot) => {
    const words = character.wears?.[slot];
    return words !== undefined ? [{ character, slot, words, made: !!character.parts?.[slot] }] : [];
  }));
};

// --- What painters are asked -------------------------------------------------

/** What to do differently, for someone who has seen an earlier try. */
const again = (wish: string | undefined) => (wish?.trim() ? `\n\nThis is another try. What has to be different this time: ${wish.trim()}` : '');
const paragraphs = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join('\n\n');

export function backgroundPrompt(p: Project, place: PlaceElement, wish?: string): string {
  const view = viewOfPlace(place);
  const landmark = place.landmark?.trim();
  // Something that is made on its own cannot be in the painting too.
  const isPiece = place.pieces.some((x) => nameOf(p, x.elementId).trim().toLowerCase() === landmark?.toLowerCase());
  return paragraphs(
    [place.name, place.about].map((x) => x?.trim()).filter(Boolean).join(': '),
    landmark && !isPiece && `What this place is known by, and what must be recognised at once: ${landmark}. Show it whole and large in the upper part of the picture, above the ground in front.`,
    place.scale?.trim() && `How large it is: ${place.scale.trim()}`,
    PLACE_VIEW_WORDS[view],
    guideLines(p, place.light),
    `${apart(p, place)}This is an empty background for a cartoon, so there are no people, no animals, no text and no frame. ${groundLine(view, p.shape)}`,
  ) + again(wish);
}

/** `rough` says why it may not do. */
export const setPainting = (p: Project, placeId: string, asset: Asset, rough?: string): Project =>
  updateElement(addAsset(p, asset), placeId, 'place', ({ rough: _, change: __, ...e }) => ({
    ...remembered(e), base: { kind: 'image', assetId: asset.id, ground: e.base.kind === 'image' ? e.base.ground : usualGround(p.shape) }, ...(rough ? { rough } : {}),
  }));

// --- Things and pictures -----------------------------------------------------

/** Things and full-screen pictures that are seen somewhere and say what they look like. */
export const artToMake = (p: Project): ElementOf<'thing' | 'picture'>[] => {
  const used = new Set(p.scenes.flatMap((s) => {
    const place = findElement(p, s.placeId);
    return [...s.placed.map((c) => c.elementId), ...(place?.kind === 'place' ? place.pieces.map((x) => x.elementId) : [])];
  }));
  return p.elements.filter((e): e is ElementOf<'thing' | 'picture'> => (e.kind === 'thing' || e.kind === 'picture') && used.has(e.id) && !!(e.about?.trim() || (e.scripted && e.name.trim())));
};
/** Something from the library that has to be different is not made until it is. */
export const isMade = (e: ElementOf<'thing' | 'picture'>): boolean => (!!e.assetId || (e.kind === 'thing' && !!e.drawing)) && !e.change?.trim();

const described = (e: ElementOf<'thing' | 'picture'>) => [e.name, e.about].map((x) => x?.trim()).filter(Boolean).join(': ');

/** Where a thing or picture is seen, what else is there, and how large it looks. */
export function contextOf(p: Project, e: ElementOf<'thing' | 'picture'>): { where?: string; beside: string[]; size?: string } {
  const places = placesShowing(p, e.id).flatMap((id) => { const place = findElement(p, id); return place?.kind === 'place' ? [place] : []; });
  const others = [
    ...places.flatMap((x) => x.pieces.map((y) => y.elementId)),
    ...p.scenes.flatMap((s) => (s.placed.some((c) => c.elementId === e.id) || places.some((x) => x.id === s.placeId && x.pieces.some((y) => y.elementId === e.id)) ? s.placed.map((c) => c.elementId) : [])),
  ];
  const beside = [...new Set(others)].filter((id) => id !== e.id).flatMap((id) => {
    const x = findElement(p, id);
    return (x?.kind === 'thing' || x?.kind === 'character') && x.name.trim() ? [x.name.trim()] : [];
  });
  const where = places.map((x) => [x.name, x.landmark].map((y) => y?.trim()).filter(Boolean).join(', with ')).filter(Boolean);
  return {
    ...(where.length ? { where: where.slice(0, 3).join('; ') } : {}), beside: beside.slice(0, 6),
    ...(e.kind === 'thing' ? { size: `about ${Math.round(e.height * 100)}% as tall as an adult` } : {}),
  };
}

export function thingPrompt(p: Project, thing: ElementOf<'thing'>, wish?: string): string {
  const { where, beside, size } = contextOf(p, thing);
  const place = findElement(p, placesShowing(p, thing.id)[0]);
  return paragraphs(
    described(thing),
    thing.why?.trim() && `Why we see it: ${thing.why.trim()}`,
    [where && `It belongs in: ${where}.`, beside.length > 0 && `It is seen beside: ${beside.join(', ')}.`, `It looks ${size}.`].filter(Boolean).join(' '),
    guideLines(p, place?.kind === 'place' ? place.light : undefined),
    `Paint only this one thing, whole and complete, ${THING_VIEW_WORDS[viewOfThing(thing)]}, filling most of the picture. Where it belongs and what is beside it are only named so that it fits in: paint nothing around it or behind it, no people, no text.`,
  ) + again(wish);
}

export function picturePrompt(p: Project, picture: ElementOf<'picture'>, wish?: string): string {
  const { where } = contextOf(p, picture);
  return paragraphs(
    described(picture),
    picture.why?.trim() && `Why we see it: ${picture.why.trim()}`,
    where && `It is shown while the story is at: ${where}.`,
    guideLines(p),
    'One full-frame picture for a cartoon, with what matters in the middle and well away from the edges. No text, letters, signatures or frame.',
  ) + again(wish);
}

/** The places a thing or picture is seen in, or is a piece of. */
export const placesShowing = (p: Project, elementId: string): string[] => elementsOf(p, 'place').filter((place) =>
  place.pieces.some((x) => x.elementId === elementId) || p.scenes.some((s) => s.placeId === place.id && s.placed.some((c) => c.elementId === elementId))).map((place) => place.id);

/** A painting for a thing or picture to match: the place it is seen in. One of somewhere else would only be copied. */
export function paintingNear(p: Project, elementId: string): Asset | undefined {
  const near = placesOf(p).find(({ place, painted }) => painted && placesShowing(p, elementId).includes(place.id));
  const base = near?.place.base;
  return base?.kind === 'image' ? p.assets.find((a) => a.id === base.assetId) : undefined;
}

/** Shows a painting for a thing or picture. `rough` says why its cut-out may look wrong. */
export const setArt = (p: Project, id: string, asset: Asset, rough?: string): Project => {
  const kind = findElement(p, id)?.kind;
  if (kind === 'picture') return updateElement(addAsset(p, asset), id, 'picture', ({ change: _, ...e }) => ({ ...remembered(e), assetId: asset.id }));
  return updateElement(addAsset(p, asset), id, 'thing', ({ rough: _, change: __, ...e }) => ({ ...remembered(e), assetId: asset.id, ...(rough ? { rough } : {}) }));
};
/** The user has looked at what the studio doubted, and is happy with it. */
export const acceptArt = (p: Project, id: string): Project => {
  const kind = findElement(p, id)?.kind;
  return kind === 'place' ? updateElement(p, id, kind, ({ rough: _, ...e }) => e) : updateElement(p, id, 'thing', ({ rough: _, ...e }) => e);
};
