/** Voices, mouth shapes, translations and paintings: what AI adds to scenes that already exist. */
import { addAsset, updateScene } from './edit';
import type { Asset, ClipOf, MouthShape, Project, Scene } from './schema';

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

/** Lines not translated yet, or whose original words have changed since. */
export function linesToTranslate(p: Project, to: string): PlacedLine[] {
  const from = originalLanguage(p);
  if (to === from) return [];
  return allLines(p).filter(({ clip }) => {
    const source = clip.versions[from]?.text.trim();
    const version = clip.versions[to];
    return !!source && (!version?.text.trim() || (version.source !== undefined && version.source.trim() !== source));
  });
}

export function applyTranslation(p: Project, to: string, lines: { id: string; source: string; text: string }[]): Project {
  const byId = new Map(lines.map((l) => [l.id, l]));
  return {
    ...p,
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
  return {
    ...p,
    languages: p.languages.filter((l) => l !== language),
    activeLanguage: p.activeLanguage === language ? originalLanguage(p) : p.activeLanguage,
    scenes: p.scenes.map((scene) => ({
      ...scene,
      clips: scene.clips.map((clip) => {
        if (clip.type !== 'dialogue' || !clip.versions[language]) return clip;
        const { [language]: _, ...versions } = clip.versions;
        return { ...clip, versions };
      }),
    })),
  };
}

// --- Backgrounds -------------------------------------------------------------

/** Where the floor usually is, as a fraction down the picture. */
export const usualGround = (shape: Project['shape']) => (shape === 'widescreen' ? 0.82 : 0.72);

/** Places described for a scene. Scenes with the same description share one painting. */
export interface PaintedPlace { place: string; scenes: Scene[]; painted: boolean }

export function placesOf(p: Project): PaintedPlace[] {
  const places = new Map<string, Scene[]>();
  for (const scene of p.scenes) {
    const place = scene.place?.trim();
    if (place) places.set(place, [...(places.get(place) ?? []), scene]);
  }
  return [...places].map(([place, scenes]) => ({ place, scenes, painted: scenes.every((s) => s.background.kind === 'image') }));
}

export const backgroundPrompt = (p: Project, place: string) => `${place}

Style: ${p.style}

This is an empty background for a cartoon, so there are no people, no animals, no text and no frame. Seen straight on from eye level. Flat, open ground fills the bottom ${p.shape === 'widescreen' ? 'fifth' : 'quarter'} of the picture from edge to edge, with nothing standing on it, because characters will be placed there.`;

/** An earlier painting of another place, for new ones to match. */
export function referencePicture(p: Project, place: string): Asset | undefined {
  const other = p.scenes.find((s) => s.background.kind === 'image' && s.place?.trim() && s.place.trim() !== place);
  return other?.background.kind === 'image' ? p.assets.find((a) => a.id === (other.background as { assetId: string }).assetId) : undefined;
}

export function setPainting(p: Project, place: string, asset: Asset): Project {
  const ground = (scene: Scene) => (scene.background.kind === 'image' ? scene.background.ground : usualGround(p.shape));
  return {
    ...addAsset(p, asset),
    scenes: p.scenes.map((s) => (s.place?.trim() === place ? { ...s, background: { kind: 'image', assetId: asset.id, ground: ground(s) } } : s)),
  };
}
