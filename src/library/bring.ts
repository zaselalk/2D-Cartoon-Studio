/** Puts elements of a cartoon in the library, and copies them from there into others. */
import { describeElement, remembered, removePiece, updateElement } from '../document/edit';
import type { Asset, Clip, Element, ElementOf, Project, Scene } from '../document/schema';
import { makePlace, newId } from '../document/templates';
import { findElement } from '../elements';
import { bare, type LibraryKind, mainOf, markOf, partsOf } from './items';

/** The kinds of element the library keeps. Narrators are a voice, and words are quicker to type than to find. */
export type Keepable = Exclude<LibraryKind, 'guide'>;
export const canKeep = (e: Element): e is ElementOf<Keepable> => e.kind !== 'narrator' && e.kind !== 'text';

const assetIds = (e: Element): string[] => ('assetId' in e && e.assetId ? [e.assetId] : e.kind === 'place' && e.base.kind === 'image' ? [e.base.assetId] : []);
const PLAIN = { kind: 'color', sky: '#dfe6ee', ground: '#c3ccd6' } as const;

// --- Into the library --------------------------------------------------------

/** What shows an item on its own: a character does a little of everything. */
function sceneFor(main: Element, placeId: string): Scene {
  const elementId = main.id;
  const base: Scene = { id: newId(), title: main.name || 'Item', placeId, placed: [], clips: [], duration: 4, transition: 'cut' };
  if (main.kind === 'character') {
    const act = (id: string, at: number, duration: number, rest: Partial<Extract<Clip, { type: 'action' }>> & Pick<Extract<Clip, { type: 'action' }>, 'action'>): Clip => ({ id, type: 'action', elementId, start: { at }, duration, ...rest });
    return {
      ...base, duration: 6.4, placed: [{ elementId, x: 900, facing: 'right' }],
      clips: [
        { id: 'shot', type: 'camera', shot: 'full', target: elementId, ease: 0, duration: 6.4, start: { at: 0 } },
        act('wave', 1, 1.8, { action: 'wave' }), act('walk', 4.2, 1.6, { action: 'walkTo', toX: 1180 }),
      ],
    };
  }
  if (main.kind === 'thing') {
    // Large enough to look at, whatever its size is in a cartoon.
    const scale = +Math.min(20, Math.max(0.05, Math.min(1.15, 1.5 / main.ratio) / main.height)).toFixed(3);
    return { ...base, placed: [{ elementId, x: 960, facing: 'right', scale }] };
  }
  return main.kind === 'picture' ? { ...base, placed: [{ elementId, x: 960, facing: 'right' }] } : base;
}

const itemId = (name: string) => `${name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '') || 'item'}-${newId()}-item`;

function itemWith(p: Project, name: string, about: NonNullable<Project['item']>, elements: Element[], scene: Scene, assets: Asset[]): Project {
  const language = p.activeLanguage;
  return {
    version: p.version, id: itemId(name), revision: 0, name: name.trim().slice(0, 80) || 'No name', resolution: p.resolution,
    // People and things look the same in every shape. What fills the picture was made for this one.
    shape: about.kind === 'character' || about.kind === 'thing' ? 'square' : p.shape,
    languages: [language], activeLanguage: language, brief: '', style: p.style, ...(p.guide ? { guide: p.guide } : {}),
    elements, scenes: [scene], assets, music: null, spending: [], ownModels: true, ...(p.ai ? { ai: p.ai } : {}), item: about,
  };
}

/** A new library item with a copy of an element, and of what a place is built from. */
export function itemFrom(p: Project, elementId: string): Project | null {
  const found = findElement(p, elementId);
  if (!found || !canKeep(found)) return null;
  const main = bare(found);
  const parts = main.kind === 'place' ? [...new Set(main.pieces.map((x) => x.elementId))].flatMap((id) => { const e = findElement(p, id); return e ? [bare(e)] : []; }) : [];
  const background = main.kind === 'place' ? main : makePlace(PLAIN, 'Plain');
  const used = new Set([main, ...parts].flatMap(assetIds));
  return itemWith(p, main.name, { kind: main.kind, elementId }, [main, ...parts, ...(background === main ? [] : [background])], sceneFor(main, background.id), p.assets.filter((a) => used.has(a.id)));
}

/** The art guide and the style of a cartoon, as an item. */
export function guideItem(p: Project, name: string): Project {
  const place = makePlace(PLAIN, 'Plain');
  return itemWith(p, name, { kind: 'guide' }, [place], sceneFor(place, place.id), []);
}

/** The item as it was, with what a cartoon has made of it since. */
export const renewed = (item: Project, made: Project): Project => ({
  ...made, id: item.id, revision: item.revision, name: item.item?.kind === 'guide' ? item.name : made.name, item: { ...made.item!, ...(item.item?.origin ? { origin: item.item.origin } : {}) },
});

/** A second item that starts as a copy, and remembers of what. */
export const extended = (item: Project, name = `${item.name.slice(0, 70)} 2`): Project => {
  const files = new Set(filesOf(item));
  const next = { ...item, id: itemId(name), revision: 0, elements: item.elements.map(bare), assets: item.assets.filter((a) => files.has(a.file)), item: { ...item.item!, origin: { id: item.id, name: item.name } } };
  return item.item?.elementId ? describeElement({ ...next, name }, item.item.elementId, { name }) : { ...next, name };
};

/** Files of the pictures an item needs. Older versions of them stay where they are. */
export const filesOf = (item: Project): string[] => {
  const ids = new Set([mainOf(item), ...partsOf(item)].flatMap((e) => (e ? assetIds(e) : [])));
  return item.assets.filter((a) => ids.has(a.id)).map((a) => a.file);
};

// --- Into a cartoon ----------------------------------------------------------

/** Adds the pictures of an item that the cartoon does not have yet, and says under which ids it has them all. */
function withAssets(p: Project, item: Project): { p: Project; idOf: (id: string) => string } {
  const files = new Set(filesOf(item));
  const ids = new Map<string, string>();
  const added: Asset[] = [];
  for (const asset of item.assets.filter((a) => files.has(a.file))) {
    const known = p.assets.find((a) => a.file === asset.file);
    const id = known?.id ?? (p.assets.some((a) => a.id === asset.id) ? newId() : asset.id);
    ids.set(asset.id, id);
    if (!known) added.push({ ...asset, id });
  }
  return { p: added.length ? { ...p, assets: [...p.assets, ...added] } : p, idOf: (id) => ids.get(id) ?? id };
}

const withIds = <E extends Element>(e: E, idOf: (id: string) => string): E => {
  if (e.kind === 'place') return e.base.kind === 'image' ? { ...e, base: { ...e.base, assetId: idOf(e.base.assetId) } } : e;
  return 'assetId' in e && e.assetId ? { ...e, assetId: idOf(e.assetId) } : e;
};
/** What someone chose to draw or paint stays that way when it is made again. */
const settled = <E extends Element>(e: E): E => (e.kind === 'thing' && (e.assetId || e.drawing) ? { ...e, art: e.assetId ? 'painted' : 'drawn' } : e);

/**
 * Copies an item into a cartoon. With `into`, it takes the place of what that element looks like now,
 * which keeps its id, its name and where it is. A place brings the things it is built from.
 */
export function bringIn(before: Project, item: Project, into?: string): { project: Project; id: string } {
  const main = mainOf(item);
  if (!main || !canKeep(main)) return { project: before, id: '' };
  const { p, idOf } = withAssets(before, item);
  const known = into === undefined ? undefined : findElement(p, into);
  const old = known?.kind === main.kind ? known : undefined;
  const id = into ?? newId();
  const from = { item: item.id, mark: markOf(item) };
  const base = { id, name: old?.name || main.name, from, ...(old?.scripted ? { scripted: old.scripted } : {}) };
  // Going back to what it looked like before stays possible.
  const earlier = old && old.kind !== 'character' ? { earlier: remembered(old).earlier, ...('why' in old ? { why: old.why } : {}) } : {};
  let project = p;
  let element: Element = { ...settled(withIds(bare(main), idOf)), ...earlier, ...base };

  if (element.kind === 'place') {
    const here = old?.kind === 'place' ? old.pieces : [];
    const taken = new Set(p.elements.flatMap((e) => (e.kind === 'place' && e.id !== id ? e.pieces.map((x) => x.id) : [])));
    const things = new Map<string, string>();
    const added: Element[] = [];
    const changed = new Map<string, Element>();
    for (const part of partsOf(item)) {
      const piece = element.pieces.find((x) => x.elementId === part.id)!;
      const mine = here.find((x) => x.id === piece.id)?.elementId ?? here.find((x) => { const e = findElement(p, x.elementId); return e?.kind === 'thing' && e.name.trim().toLowerCase() === part.name.trim().toLowerCase(); })?.elementId;
      const thing = mine === undefined ? undefined : findElement(p, mine);
      const copy = settled(withIds(bare(part), idOf));
      if (thing?.kind === 'thing' && copy.kind === 'thing') {
        changed.set(thing.id, { ...copy, id: thing.id, name: thing.name, earlier: remembered(thing).earlier, why: thing.why, ...(thing.scripted ? { scripted: thing.scripted } : {}) });
        things.set(part.id, thing.id);
      } else {
        const own = p.elements.some((e) => e.id === part.id) || part.id === id ? newId() : part.id;
        added.push({ ...copy, id: own });
        things.set(part.id, own);
      }
    }
    // Scenes say things about pieces by their ids, so those stay the same where they can.
    element = { ...element, pieces: element.pieces.map((x) => ({ ...x, id: taken.has(x.id) ? newId() : x.id, elementId: things.get(x.elementId) ?? x.elementId })) };
    const kept = new Set(element.pieces.map((x) => x.id));
    for (const gone of here.filter((x) => !kept.has(x.id))) project = removePiece(project, id, gone.id);
    project = { ...project, elements: [...project.elements.map((e) => changed.get(e.id) ?? e), ...added] };
  }

  if (!old) return { project: { ...project, elements: [...project.elements.filter((e) => e.id !== id), element] }, id };
  const next = updateElement(project, id, old.kind, () => element as typeof old);
  return { project: describeElement(next, id, { about: element.about ?? '' }), id };
}

export const withGuide = (p: Project, item: Project): Project => ({ ...p, style: item.style, guide: item.guide, guideFrom: { item: item.id, mark: markOf(item) } });

/** Notes that an element, or with null the art guide, is a copy of an item as that is now, or that whoever has it has seen what changed. */
export const linkedTo = (p: Project, elementId: string | null, { id: item, mark }: { id: string; mark: string }): Project => {
  const from = { item, mark };
  return elementId === null ? { ...p, guideFrom: from } : { ...p, elements: p.elements.map((e) => (e.id === elementId ? { ...e, from } : e)) };
};
