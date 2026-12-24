/** What a cartoon asks of its models, worked out from its script, or from its scenes once there are some. */
import { SHAPES } from '../project';
import type { Art, ElementOf, Project } from '../document/schema';
import { scriptSeconds, spokenLines } from '../document/storyboard';
import { allLines, originalLanguage, placesOf } from '../document/takes';
import { elementsOf } from '../elements';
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
export const thingsToMake = (p: Project): ElementOf<'thing'>[] => elementsOf(p, 'thing').filter((e) => !e.assetId && !e.drawing);

export function needsOf(p: Project): Needs {
  const script = p.story && ['idea', 'script', 'models'].includes(p.story.step) ? p.story.script : null;
  const things = thingsToMake(p);
  const rest = {
    languages: p.languages,
    things: elementsOf(p, 'thing').filter((e) => !e.assetId).length,
    drawn: things.filter((t) => artOf(t) === 'drawn').length,
    painted: things.filter((t) => artOf(t) === 'painted').length + elementsOf(p, 'picture').filter((e) => !e.assetId).length,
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
