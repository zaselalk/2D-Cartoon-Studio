/** What a cartoon asks of its models, worked out from its script, or from its scenes once there are some. */
import { SHAPES } from '../project';
import type { Art, Element, ElementOf, Project } from '../document/schema';
import { isReal } from '../document/facts';
import { elementsOfScript, scriptSeconds, spokenLines } from '../document/storyboard';
import { allLines, originalLanguage, placesOf } from '../document/takes';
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
  /** Things to be drawn as shapes, and things and full-screen pictures to be painted. */
  drawn: number;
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
export const artOf = (thing: ElementOf<'thing'>): Art => thing.art ?? suggestedArt(thing).art;

/** Things and pictures that already have a picture need nothing more. */
export const thingsToMake = (p: Project): ElementOf<'thing'>[] => withScripted(p).filter((e) => e.kind === 'thing' && !e.assetId && !e.drawing) as ElementOf<'thing'>[];

/** The script to go by while there are no scenes yet. */
const scriptAhead = (p: Project) => (p.story && ['idea', 'facts', 'script', 'models'].includes(p.story.step) ? p.story.script : null);
/** All elements, with those the script will add. */
const withScripted = (p: Project): Element[] => {
  const coming = scriptAhead(p) ? elementsOfScript(p) : [];
  return [...p.elements.filter((e) => !coming.some((x) => x.id === e.id)), ...coming];
};

export function needsOf(p: Project): Needs {
  const script = scriptAhead(p);
  const elements = withScripted(p);
  const things = thingsToMake(p);
  const rest = {
    languages: p.languages,
    things: elements.filter((e) => e.kind === 'thing' && !e.assetId).length,
    drawn: things.filter((t) => artOf(t) === 'drawn').length,
    painted: things.filter((t) => artOf(t) === 'painted').length + elements.filter((e) => e.kind === 'picture' && !e.assetId).length,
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
      places: new Set(script.scenes.map((s) => s.place.trim()).filter(Boolean)).size,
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
