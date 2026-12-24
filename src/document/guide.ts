/** The art guide: what all pictures of a cartoon have in common, and what each request for one is told. */
import type { GuideReply } from '../ai/replies';
import { elementsOf, findElement } from '../elements';
import type { ElementOf, Guide, PlaceElement, PlaceView, Project, Script, ThingView } from './schema';

export const NO_GUIDE: Guide = { setting: '', look: '', light: '', avoid: '', colors: [] };
export const hasGuide = ({ guide: g }: Pick<Project, 'guide'>): boolean => !!g && (g.colors.length > 0 || [g.setting, g.look, g.light, g.avoid].some((x) => x.trim()));

/** Written into every request for a painting. A place's own light goes before the usual one. */
export function guideLines(p: Pick<Project, 'style' | 'guide'>, light?: string): string {
  const g = p.guide ?? NO_GUIDE;
  const line = (label: string, words: string | undefined) => (words?.trim() ? [`${label}: ${words.trim()}`] : []);
  return [
    ...line('Style', p.style), ...line('Where and when', g.setting), ...line('Look', g.look),
    ...line('Colours to build it from, where they fit', g.colors.map(({ name, hex }) => [name.trim(), hex].filter(Boolean).join(' ')).join(', ')),
    ...line('Light', light?.trim() || g.light), ...line('Avoid', g.avoid),
  ].join('\n');
}

export const viewOfPlace = (e: { view?: PlaceView }): PlaceView => e.view ?? 'level';
export const viewOfThing = (e: { view?: ThingView }): ThingView => e.view ?? 'side';

export const groundLine = (view: PlaceView, shape: Project['shape']) => {
  const ground = { level: 'open ground', low: 'open ground', far: 'open ground', high: 'ground of the ledge we stand on', inside: 'empty floor' }[view];
  return `Flat ${ground} fills the bottom ${shape === 'widescreen' ? 'fifth' : 'quarter'} of the picture from edge to edge, made of what is found in this place and drawn with the same care as the rest: a few cracks, tufts, joints or shadows, never one plain colour. Nothing stands on it, because characters will be placed there.`;
};

// --- Writing it for a cartoon that has none ----------------------------------

/** The cartoon as it is, for someone who is to write its art guide. */
export function describeForGuide(p: Project) {
  const script = p.story?.script;
  const plain = (e: { name: string; about?: string }) => ({ name: e.name, description: e.about ?? '' });
  const places = elementsOf(p, 'place').filter((e) => p.scenes.some((s) => s.placeId === e.id) && e.about?.trim());
  const staged = places.length > 0;
  const art = p.elements.filter((e): e is ElementOf<'thing' | 'picture'> => e.kind === 'thing' || e.kind === 'picture');
  return {
    topic: p.brief, style: p.style,
    characters: (staged || !script ? elementsOf(p, 'character') : script.characters).map(plain),
    places: staged || !script
      ? places.map((e) => ({ ...plain(e), pieces: e.pieces.map((x) => findElement(p, x.elementId)?.name ?? '').filter(Boolean) }))
      : (script.places ?? []).map((x) => ({ ...plain(x), pieces: x.way === 'pieces' ? x.pieces.map((y) => y.name).filter(Boolean) : [] })),
    items: [
      ...(staged || !script ? art.map(({ kind, ...e }) => ({ kind, ...plain(e) })) : (script.items ?? []).flatMap(({ kind, ...x }) => (kind === 'text' ? [] : [{ kind, ...plain(x) }]))),
      ...elementsOf(p, 'text').map((e) => ({ kind: 'text' as const, name: e.name, description: 'Words on screen' })),
    ],
    lines: script ? script.scenes.flatMap((s) => s.lines.map((l) => l.text)) : p.scenes.flatMap((s) => s.clips.flatMap((c) => (c.type === 'dialogue' ? [c.versions[p.languages[0]]?.text ?? ''] : []))).filter(Boolean),
  };
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const words = (value: string | null | undefined, most: number) => value?.trim().slice(0, most) || undefined;
const hexOf = (value: string) => value.trim().replace(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3').replace(/^#?/, '#').toLowerCase();

export const guideFrom = (g: GuideReply['guide']): Guide => ({
  setting: g.setting.trim().slice(0, 500), look: g.look.trim().slice(0, 500), light: g.light.trim().slice(0, 300), avoid: g.avoid.trim().slice(0, 500),
  colors: g.colors.map(({ name, hex }) => ({ name: name.trim().slice(0, 40), hex: hexOf(hex) })).filter(({ hex }) => /^#[0-9a-f]{6}$/.test(hex)).slice(0, 10),
});
export type Sight = Pick<PlaceElement, 'landmark' | 'scale' | 'view' | 'light'>;
export const sightFrom = (x: { landmark: string | null; scale: string | null; view: PlaceView; light: string }): Sight => {
  const [landmark, scale, light] = [words(x.landmark, 200), words(x.scale, 200), words(x.light, 200)];
  return { ...(landmark ? { landmark } : {}), ...(scale ? { scale } : {}), view: x.view, ...(light ? { light } : {}) };
};

/** Puts a guide in a cartoon. It says how places and things are seen, but changes none of their descriptions. */
export function applyGuide(p: Project, reply: GuideReply): Project {
  const sightOf = (name: string) => { const x = reply.places.find((y) => same(y.name, name)); return x ? sightFrom(x) : {}; };
  const seen = (name: string) => {
    const x = reply.items.find((y) => same(y.name, name));
    const why = words(x?.why, 300);
    return { ...(x?.view ? { view: x.view } : {}), ...(why ? { why } : {}) };
  };
  const script = p.story?.script;
  return {
    ...p, guide: guideFrom(reply.guide),
    elements: p.elements.map((e) => {
      if (e.kind === 'place') return { ...e, ...sightOf(e.name) };
      if (e.kind === 'thing') return { ...e, ...seen(e.name) };
      const { why } = seen(e.name);
      return e.kind === 'picture' && why ? { ...e, why } : e;
    }),
    ...(script ? {
      story: { ...p.story!, script: { ...script, places: script.places?.map((x) => ({ ...x, ...sightOf(x.name) })), items: script.items?.map((x) => (x.kind === 'text' ? x : { ...x, ...seen(x.name) })), asked: askedFrom(reply.asked, script) } },
    } : {}),
  };
}

// --- What was asked for ------------------------------------------------------

interface Named { id: string; name: string; about: string }
const namedIn = (s: Script): Named[] => [
  ...s.characters, ...(s.items ?? []), ...(s.places ?? []).flatMap((x): Named[] => [{ ...x, about: `${x.about} ${x.landmark ?? ''}` }, ...(x.way === 'pieces' ? x.pieces : [])]),
];
/** What the idea asks to see, with what the writer says shows it. */
export const askedFrom = (asked: GuideReply['asked'], script: Script): Script['asked'] => asked.filter((x) => x.what.trim()).slice(0, 20).map(({ what, shownBy }) => {
  const by = shownBy === null ? undefined : namedIn(script).find((x) => same(x.name, shownBy))?.id;
  return { what: what.trim().slice(0, 120), ...(by ? { by } : {}) };
});

const stem = (word: string) => word.replace(/(ies|es|s)$/, '');
const stemsOf = (text: string) => (text.toLowerCase().match(/[\p{L}\p{M}\d]{3,}/gu) ?? []).filter((w) => !['the', 'and', 'with', 'from', 'some'].includes(w)).map(stem);
/** What the idea asks to see that nothing in the script shows. The writer's word is only taken for what is really there. */
export function leftOut(script: Script): string[] {
  const there = namedIn(script);
  return (script.asked ?? []).filter(({ what, by }) => {
    if (by && there.some((x) => x.id === by)) return false;
    const wanted = stemsOf(what);
    return !there.some((x) => { const has = new Set(stemsOf(`${x.name} ${x.about}`)); return wanted.length > 0 && wanted.every((w) => has.has(w)); });
  }).map((x) => x.what);
}
export const forgetAsked = (script: Script, what: string): Script => ({ ...script, asked: script.asked?.filter((x) => x.what !== what) });
/** Adds what was left out as something to see, which counts as having it. */
export const addAsked = (script: Script, what: string, kind: 'thing' | 'picture', id: string): Script => ({
  ...script,
  items: [...script.items ?? [], { id, kind, name: what.replace(/^(the|a|an)\s+/i, '').replace(/^./, (c) => c.toUpperCase()).slice(0, 80), about: '', scenes: script.scenes.length === 1 ? [script.scenes[0].id] : [], ...(kind === 'thing' ? { height: 0.5 } : {}) }],
  asked: script.asked?.map((x) => (x.what === what ? { what, by: id } : x)),
});

/** A place's landmark is painted in, so it is never one of its pieces as well. */
export const withoutLandmark = <T extends { name: string }>(pieces: T[], landmark: string | null | undefined): T[] => (landmark?.trim() ? pieces.filter((x) => !same(x.name, landmark)) : pieces);
