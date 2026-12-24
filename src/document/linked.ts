/** Scripts that take some of what they need from the library. */
import { findElement } from '../elements';
import type { Element, Project, Script, ScriptMark, ScriptPlace } from './schema';

/** The kinds of element the library keeps. Narrators are a voice, and words are quicker to type than to find. */
export type Keepable = 'character' | 'thing' | 'place' | 'picture';

/** What in a script can come from the library. */
export const entriesOf = (script: Script): { id: string; kind: Keepable; name: string; about: string }[] => [
  ...script.characters.map((x) => ({ ...x, kind: 'character' as const })),
  ...(script.items ?? []).flatMap((x) => (x.kind === 'text' ? [] : [{ ...x, kind: x.kind }])),
  ...(script.places ?? []).map((x) => ({ ...x, kind: 'place' as const })),
  ...(script.places ?? []).flatMap((x) => x.pieces.map((y) => ({ ...y, kind: 'thing' as const }))),
].map(({ id, kind, name, about }) => ({ id, kind, name, about }));

export const markFor = (script: Script | null | undefined, id: string): ScriptMark | undefined => script?.library?.find((m) => m.for === id);
/** The script with what the library's copies really look like, for whoever stages it or counts what is left to make. */
export function asDrawn(p: Project): Script | null {
  const script = p.story?.script;
  if (!script?.library?.some((m) => m.way !== 'new')) return script ?? null;
  const copyOf = <K extends Keepable>(id: string, kind: K) => {
    const mark = markFor(script, id);
    const e = mark && mark.way !== 'new' ? findElement(p, id) : undefined;
    return e?.from && e.kind === kind ? e as Extract<Element, { kind: K }> : undefined;
  };
  const seen = (e: Extract<Element, { kind: 'thing' }>) => ({ about: e.about ?? '', height: e.height, ...(e.view ? { view: e.view } : {}) });
  const places = script.places?.map((x): ScriptPlace => {
    const place = copyOf(x.id, 'place');
    if (!place) return { ...x, pieces: x.pieces.map((y) => { const thing = copyOf(y.id, 'thing'); return thing ? { ...y, ...seen(thing) } : y; }) };
    const pieces = [...new Set(place.pieces.map((y) => y.elementId))].flatMap((id) => { const e = findElement(p, id); return e?.kind === 'thing' ? [{ id, name: e.name, ...seen(e) }] : []; });
    const { landmark, scale, view, light } = place;
    return { id: x.id, name: x.name, why: x.why, about: place.about ?? '', way: pieces.length ? 'pieces' : 'picture', pieces, landmark, scale, view, light };
  });
  return {
    ...script,
    characters: script.characters.map((c) => { const e = copyOf(c.id, 'character'); return e ? { ...c, about: e.about?.slice(0, 500) || c.about, look: e.look, wears: e.wears, sounds: e.sounds ?? c.sounds } : c; }),
    ...(script.items ? { items: script.items.map((x) => {
      const thing = x.kind === 'thing' ? copyOf(x.id, 'thing') : undefined;
      const picture = x.kind === 'picture' ? copyOf(x.id, 'picture') : undefined;
      return thing ? { ...x, ...seen(thing) } : picture ? { ...x, about: picture.about ?? '' } : x;
    }) } : {}),
    ...(places ? { places } : {}),
    scenes: script.scenes.map((s) => { const place = s.placeId !== undefined && copyOf(s.placeId, 'place') ? places?.find((x) => x.id === s.placeId) : undefined; return place ? { ...s, place: place.about } : s; }),
  };
}
