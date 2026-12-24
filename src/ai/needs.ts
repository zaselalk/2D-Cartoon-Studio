/** What a cartoon asks of its models, worked out from its script, or from its scenes once there are some. */
import { SHAPES } from '../project';
import type { AiJob, Art, Element, ElementOf, Project } from '../document/schema';
import { isReal } from '../document/facts';
import { elementsOf, findElement } from '../elements';
import { elementsOfScript, scriptSeconds, spokenLines } from '../document/storyboard';
import { asDrawn } from '../document/linked';
import { allLines, clothesToDraw, isMade, isPainted, linesToTranslate, linesToVoice, originalLanguage, placesOf, wordsToTranslate } from '../document/takes';
import { estimateSpeech } from '../document/layout';

export interface Needs {
  lines: number;
  /** Characters of text in all the lines, in one language. */
  letters: number;
  /** Seconds of speech in one language. */
  spoken: number;
  speakers: number;
  scenes: number;
  languages: string[];
  /** Backgrounds to paint, one per different place. */
  places: number;
  /** Things without a picture of the user's own, which can be drawn or have their drawing changed. */
  things: number;
  /** Things and clothes to be drawn as shapes, and things and full-screen pictures to be painted. */
  drawn: number;
  /** How many of those are clothes, which are drawn from the side and from the front. */
  twice?: number;
  painted: number;
  /** Whether it is about something real, so that facts are needed. */
  real?: boolean;
  /** Such as "9:16". */
  shape: string;
}

/** Words that say a picture needs detail and texture, which shapes cannot give. */
const DETAILED = /\b(fresco|mural|paintings?|portrait|statue|sculpture|carv(ed|ing)s?|ruins?|ancient|ornate|detailed|realistic|photo(graph)?|texture[ds]?|weathered|crumbling|rocky?|cliff|mountain|jungle|forest|crowd|fur(ry)?|feathers?|engraved|tapestry|map)\b/i;

/** Whether shapes will do for a thing, judged from its description. */
export function suggestedArt(thing: Pick<ElementOf<'thing'>, 'name' | 'about'>): { art: Art; why: string } {
  const word = DETAILED.exec(`${thing.name} ${thing.about ?? ''}`)?.[0];
  return word
    ? { art: 'painted', why: `“${word.toLowerCase()}” suggests detail that simple shapes cannot show` }
    : { art: 'drawn', why: 'simple shapes suit it, and it can be changed later in words' };
}

/** The things a place is built from, for every place a thing is a piece of. */
function piecesWith(p: Project, id: string): { place: string; things: Pick<ElementOf<'thing'>, 'name' | 'about'>[] }[] {
  const ahead = scriptAhead(p)?.places?.filter((x) => x.way === 'pieces').map((x) => ({ place: x.name, ids: x.pieces.map((y) => y.id), things: x.pieces }));
  const places = ahead ?? elementsOf(p, 'place').map((x) => ({
    place: x.name, ids: x.pieces.map((y) => y.elementId), things: x.pieces.flatMap((y) => { const e = findElement(p, y.elementId); return e?.kind === 'thing' ? [e] : []; }),
  }));
  return places.filter((x) => x.ids.includes(id));
}
/** The studio's advice for a thing. The pieces of one place all go the same way, so that they look as if they belong together. */
export function suggestionFor(p: Project, thing: ElementOf<'thing'>): { art: Art; why: string } {
  const own = suggestedArt(thing);
  if (own.art === 'painted') return own;
  const place = piecesWith(p, thing.id).find((x) => x.things.some((y) => suggestedArt(y).art === 'painted'));
  return place ? { art: 'painted', why: `other pieces of “${place.place}” are painted, and all of them should match` } : own;
}
export const artOf = (p: Project, thing: ElementOf<'thing'>): Art => thing.art ?? suggestionFor(p, thing).art;

/** Things and pictures that already have a picture need nothing more. */
export const thingsToMake = (p: Project): ElementOf<'thing'>[] => withScripted(p).filter((e) => e.kind === 'thing' && !isMade(e)) as ElementOf<'thing'>[];

/** The script to go by while there are no scenes yet. */
const scriptAhead = (p: Project) => (p.story && ['idea', 'facts', 'script', 'models'].includes(p.story.step) ? asDrawn(p) : null);
/** All elements, with those the script will add. */
const withScripted = (p: Project): Element[] => {
  const coming = scriptAhead(p) ? elementsOfScript(p) : [];
  return [...p.elements.filter((e) => !coming.some((x) => x.id === e.id)), ...coming];
};

/** Whether a job still has work in this cartoon, has done it, or has none yet. */
export type JobState = 'now' | 'done' | 'later';
export function stateOf(p: Project, job: AiJob, n: Needs = needsOf(p)): JobState {
  const ahead = !!scriptAhead(p);
  const lines = allLines(p).length > 0 && !ahead;
  const has = (left: boolean, any: boolean): JobState => (left ? 'now' : any ? 'done' : 'later');
  switch (job) {
    case 'researcher': return has(!!n.real && !p.story?.script && !p.story?.facts?.list.length, !!n.real);
    case 'writer': return has(!p.story?.script && !lines, true);
    case 'director': return has(!lines, true);
    case 'translator': return has(n.languages.length > 1 && (ahead || waitingLanguages(p).length > 0), n.languages.length > 1);
    case 'voice': return has(!lines || n.languages.some((l) => linesToVoice({ ...p, activeLanguage: l }).length > 0), true);
    case 'background': return has(ahead ? n.places > 0 || !p.story?.script?.library : n.places === 0 || unpainted(p) > 0, true);
    case 'drawer': return has(n.drawn > 0, n.things > 0);
    case 'illustrator': return has(n.painted > 0, p.elements.some((e) => (e.kind === 'thing' || e.kind === 'picture') && e.assetId));
  }
}
const waitingLanguages = (p: Project) => p.languages.filter((l) => linesToTranslate(p, l).length + wordsToTranslate(p, l).length > 0);
const unpainted = (p: Project) => placesOf(p).filter((x) => !x.painted).length;

/** The same needs, counting only what is not made yet, for saying what the rest will cost. */
export function needsLeft(p: Project, job: AiJob, n: Needs = needsOf(p)): Needs {
  if (scriptAhead(p) || allLines(p).length === 0) return n;
  if (job === 'background') return { ...n, places: unpainted(p) };
  if (job === 'translator') return { ...n, languages: [n.languages[0], ...waitingLanguages(p)] };
  if (job !== 'voice') return n;
  const texts = n.languages.flatMap((l) => linesToVoice({ ...p, activeLanguage: l }).map(({ clip }) => clip.versions[l].text));
  return { ...n, languages: [n.languages[0]], lines: texts.length, letters: texts.join('').length, spoken: texts.reduce((sum, t) => sum + estimateSpeech(t), 0) };
}

/** Whether a place of the script comes painted from the library. */
const hasPainting = (p: Project, id = '') => { const e = findElement(p, id); return e?.kind === 'place' && !!e.from && isPainted(e); };

export function needsOf(p: Project): Needs {
  const script = scriptAhead(p);
  const elements = withScripted(p);
  const things = thingsToMake(p);
  const clothes = script ? script.characters.flatMap((c) => { const e = findElement(p, c.id); return (['top', 'hat'] as const).filter((slot) => c.wears?.[slot]?.trim() && !(e?.kind === 'character' && e.from && e.parts?.[slot])); }).length : clothesToDraw(p).length;
  const rest = {
    languages: p.languages,
    things: elements.filter((e) => e.kind === 'thing' && !e.assetId).length,
    drawn: things.filter((t) => artOf(p, t) === 'drawn').length + clothes,
    ...(clothes ? { twice: clothes } : {}),
    painted: things.filter((t) => artOf(p, t) === 'painted').length + elements.filter((e) => e.kind === 'picture' && !isMade(e)).length,
    ...(isReal(p) ? { real: true } : {}),
    shape: SHAPES[p.shape].ratio.join(':'),
  };
  if (script) {
    const lines = script.scenes.flatMap(spokenLines);
    return {
      ...rest,
      lines: lines.length,
      letters: lines.reduce((sum, l) => sum + l.text.length, 0),
      spoken: scriptSeconds(script),
      speakers: new Set(lines.map((l) => l.elementId)).size,
      scenes: script.scenes.length,
      places: new Set(script.scenes.filter((s) => !hasPainting(p, s.placeId)).map((s) => s.place.trim()).filter(Boolean)).size,
    };
  }
  const language = originalLanguage(p);
  const lines = allLines(p).map(({ clip }) => ({ who: clip.elementId, text: clip.versions[language]?.text.trim() ?? '' })).filter((l) => l.text);
  return {
    ...rest,
    lines: lines.length,
    letters: lines.reduce((sum, l) => sum + l.text.length, 0),
    spoken: lines.reduce((sum, l) => sum + estimateSpeech(l.text), 0),
    speakers: new Set(lines.map((l) => l.who)).size,
    scenes: p.scenes.length,
    places: placesOf(p).length,
  };
}
