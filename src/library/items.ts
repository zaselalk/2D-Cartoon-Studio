/**
 * What the library is made of. An item is a small project of its own, so that everything
 * that can be done with a cartoon can be done with it too. Also used by the server.
 */
import type { Element, Project } from '../document/schema.ts';

export type LibraryKind = NonNullable<Project['item']>['kind'];

/** Told apart from cartoons by the end of their ids, where a cartoon always has eight letters. */
export const isItemId = (id: string): boolean => id.endsWith('-item');

/** An item as it is listed. */
export interface LibraryEntry {
  id: string;
  kind: LibraryKind;
  name: string;
  about: string;
  /** Other words it may be looked for by, such as what a place is built from. */
  more: string;
  /** How it is drawn. */
  style: string;
  shape: Project['shape'];
  resolution: Project['resolution'];
  updatedAt: string;
  /** Changes whenever what a cartoon would get changes. */
  mark: string;
  /** Left out for something that is only described so far. */
  made?: true;
  origin?: { id: string; name: string };
  /** Only for art guides. */
  colors?: string[];
}

/** The same for the same content, whatever order it was written in. */
const plain = (value: unknown): string => {
  if (Array.isArray(value)) return `[${value.map(plain).join()}]`;
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  return `{${Object.entries(value).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${JSON.stringify(k)}:${plain(v)}`).join()}}`;
};
/** Short, and only for noticing changes (cyrb53). */
function hash(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i += 1) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

/** The element an item is about. Art guides have none. */
export const mainOf = (item: Project): Element | undefined => item.elements.find((e) => e.id === item.item?.elementId);
/** What goes along with it: the things a place is built from. */
export const partsOf = (item: Project): Element[] => {
  const main = mainOf(item);
  return main?.kind === 'place' ? [...new Set(main.pieces.map((x) => x.elementId))].flatMap((id) => item.elements.find((e) => e.id === id) ?? []) : [];
};

/** An element without its past, and without what is only so in the cartoon it is in. */
export function bare<E extends Element>(e: E): E {
  const { earlier: _, rough: __, scripted: ___, from: ____, change: _____, why: ______, ...rest } = e as E & { earlier?: unknown; rough?: unknown; change?: unknown; why?: unknown };
  return rest as unknown as E;
}

/** What a cartoon would get, as a few letters. Names and ids do not count, because each cartoon has its own. */
export function markOf(item: Project): string {
  if (item.item?.kind === 'guide') return hash(plain({ style: item.style, guide: item.guide }));
  const file = (id: unknown) => item.assets.find((a) => a.id === id)?.file;
  const parts = partsOf(item);
  return hash(plain([mainOf(item), ...parts].flatMap((e) => (e ? [{
    ...bare(e), id: '', name: '', about: e.about?.trim() ?? '',
    ...(e.kind === 'thing' && (e.assetId || e.drawing) ? { art: '' } : {}), ...('assetId' in e ? { assetId: file(e.assetId) } : {}),
    ...(e.kind === 'place' ? {
      pieces: e.pieces.map((x) => ({ ...x, id: '', elementId: parts.findIndex((y) => y.id === x.elementId) })), ...(e.base.kind === 'image' ? { base: { ...e.base, assetId: file(e.base.assetId) } } : {}),
    } : {}),
  }] : []))));
}

/** Whether there is something to see. Art guides are only words and colours. */
const isFinished = (e: Element | undefined): boolean => !e || e.kind === 'character' || (e.kind === 'place' ? e.base.kind === 'image' : e.kind === 'thing' ? !!(e.assetId || e.drawing) : e.kind === 'picture' && !!e.assetId);

export function entryOf(item: Project, updatedAt: string): LibraryEntry | null {
  if (!item.item) return null;
  const { kind, origin } = item.item;
  const main = mainOf(item);
  if (kind !== 'guide' && main?.kind !== kind) return null;
  const more = main?.kind === 'place' ? [main.landmark, main.light, ...partsOf(item).map((e) => e.name)] : main?.kind === 'character' ? [main.wears?.top, main.wears?.hat] : [];
  return {
    id: item.id, kind, name: item.name, about: (kind === 'guide' ? item.guide?.setting : main?.about)?.trim() ?? '', more: more.filter(Boolean).join(', '), style: item.style,
    shape: item.shape, resolution: item.resolution, updatedAt, mark: markOf(item), ...(isFinished(main) ? { made: true as const } : {}), ...(origin ? { origin } : {}), ...(kind === 'guide' ? { colors: item.guide?.colors.map((c) => c.hex) ?? [] } : {}),
  };
}

const tidy = (style: string) => style.toLowerCase().replace(/[\s.,;]+/g, ' ').trim();
export const sameStyle = (a: { style: string }, b: { style: string }): boolean => tidy(a.style) === tidy(b.style);

/** From this many items on, words alone miss too much and searching by meaning is offered. */
export const MANY = 200;

// --- Finding by words --------------------------------------------------------

const COMMON = new Set(['the', 'and', 'with', 'from', 'some', 'for', 'that', 'this', 'who', 'are', 'his', 'her', 'its', 'has', 'was', 'very', 'into', 'over', 'out', 'one', 'two']);
const stem = (word: string) => (word.length > 4 ? word.replace(/(ies|es|s|ing|ed)$/, '') : word.length > 3 ? word.replace(/s$/, '') : word);
export const stemsOf = (text: string): string[] => (text.toLowerCase().match(/[\p{L}\p{M}\d]{2,}/gu) ?? []).filter((w) => !COMMON.has(w)).map(stem);

type Findable = Pick<LibraryEntry, 'name' | 'about' | 'more'>;
/** Entries that have to do with some words, the likeliest first. Rare words count for more than those found everywhere. */
export function byWords<E extends Findable>(words: string, entries: E[]): E[] {
  const wanted = [...new Set(stemsOf(words))];
  const known = entries.map((e) => ({ e, name: stemsOf(e.name), rest: new Set(stemsOf(`${e.about} ${e.more}`)) }));
  const has = (list: Iterable<string>, w: string) => { for (const x of list) if (x === w || (w.length > 2 && x.startsWith(w))) return true; return false; };
  const worth = new Map(wanted.map((w) => [w, Math.log(1 + entries.length / (1 + known.filter((k) => has(k.name, w) || has(k.rest, w)).length))]));
  return known.map(({ e, name, rest }) => ({ e, score: wanted.reduce((sum, w) => sum + worth.get(w)! * (has(name, w) ? 3 : has(rest, w) ? 1 : 0), 0) }))
    .filter((x) => x.score > 0).sort((a, b) => b.score - a.score).map((x) => x.e);
}

/** One order out of several, where being near the top of any counts most. */
export function together<E>(orders: E[][]): E[] {
  const score = new Map<E, number>();
  for (const order of orders) order.forEach((e, i) => score.set(e, (score.get(e) ?? 0) + 1 / (60 + i)));
  return [...score].sort((a, b) => b[1] - a[1]).map(([e]) => e);
}

/** For a search box: only what has every word, however little of it has been typed. */
export function having<E extends Findable>(words: string, entries: E[]): E[] {
  const parts = words.toLowerCase().split(/\s+/).filter(Boolean);
  return entries.filter((e) => { const text = `${e.name} ${e.about} ${e.more}`.toLowerCase(); return parts.every((w) => text.includes(w)); });
}
