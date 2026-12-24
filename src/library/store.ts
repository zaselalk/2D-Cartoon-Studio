/** The page's copy of the library, and what goes between it and cartoons. */
import { useEffect, useSyncExternalStore } from 'react';
import { createProject, listLibrary, loadProject, matchLibrary, removeProject, saveProject, takeAssets } from '../api';
import type { Element, Project } from '../document/schema';
import { findElement } from '../elements';
import type { OpenProject } from '../projectStore';
import { bringIn, extended, filesOf, guideItem, itemFrom, linkedTo, renewed, withGuide } from './bring';
import type { Keepable } from '../document/linked';
import { byWords, type LibraryEntry, MANY, markOf, together } from './items';

interface Loaded { value?: LibraryEntry[]; error?: string }
let library: Loaded = {};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; };

let readAt = 0;
export async function refreshLibrary(): Promise<LibraryEntry[]> {
  readAt = Date.now();
  try {
    library = { value: await listLibrary() };
  } catch (error) {
    library = { ...library, error: error instanceof Error ? error.message : String(error) };
  }
  listeners.forEach((l) => l());
  return library.value ?? [];
}

/** Everything in the library, the latest first. Read again when a screen that shows it opens, unless that has only just been done. */
export function useLibrary(): Loaded {
  const state = useSyncExternalStore(subscribe, () => library);
  useEffect(() => { if (Date.now() - readAt > 3000) void refreshLibrary(); }, []);
  return state;
}

type Usable = LibraryEntry & { kind: Keepable };
/** The items that have most to do with some words, the likeliest first. How that is found out is nobody else's business. */
export async function findMatches<E extends LibraryEntry>(words: string, entries: E[]): Promise<E[]> {
  const worded = byWords(words, entries);
  if ((library.value?.length ?? 0) < MANY || !words.trim()) return worded;
  // The words are good enough to go on with when the service is not.
  const ids = await matchLibrary(words, AbortSignal.timeout(30_000)).then((r) => r.ids, () => null);
  return ids ? together([worded, ids.flatMap((id) => entries.find((e) => e.id === id) ?? [])]) : worded;
}
/** Few enough to all go with a request. */
const MOST_OFFERED = 40;
/** What a writer may choose from: all there is, or what has to do with the story when that is too much. Nothing if the library cannot be read. */
export async function likely(words: string): Promise<Usable[]> {
  const all = (await refreshLibrary()).filter((e): e is Usable => e.kind !== 'guide' && !!e.made);
  return all.length <= MOST_OFFERED ? all : (await findMatches(words, all)).slice(0, MOST_OFFERED);
}

/** The item a cartoon's copy is from, and whether that has changed since. */
export function linkOf(from: Element['from'], entries: LibraryEntry[] | undefined): { entry: LibraryEntry; newer: boolean } | null {
  const entry = from && entries?.find((e) => e.id === from.item);
  return entry ? { entry, newer: entry.mark !== from.mark } : null;
}

const now = (open: OpenProject) => open.getState().project;

/** Stores a new item with its pictures, or nothing at all if they cannot be copied. */
async function store(item: Project, from: string): Promise<void> {
  await createProject(item);
  try {
    await takeAssets(item.id, from, filesOf(item));
  } catch (error) {
    await removeProject(item.id).catch(() => {});
    throw error;
  }
}

/** Puts a copy of an element, or with null of the art guide, in the library. */
export async function saveToLibrary(open: OpenProject, elementId: string | null, name: string): Promise<void> {
  const p = now(open);
  const made = elementId === null ? guideItem(p, name) : itemFrom({ ...p, elements: p.elements.map((e) => (e.id === elementId ? { ...e, name: name.trim() || e.name } : e)) }, elementId);
  if (!made) return;
  // Something that began as a copy of an item and was saved as a new one extends that item.
  const from = elementId === null ? p.guideFrom : findElement(p, elementId)?.from;
  const origin = from && library.value?.find((e) => e.id === from.item);
  const item = origin ? { ...made, item: { ...made.item!, origin: { id: origin.id, name: origin.name } } } : made;
  await store(item, p.id);
  open.update((x) => linkedTo(x, elementId, { id: item.id, mark: markOf(item) }));
  await refreshLibrary();
}

/** Changes the item to what the cartoon has made of it. Other cartoons keep what they have. */
export async function updateItem(open: OpenProject, elementId: string | null, itemId: string): Promise<void> {
  const p = now(open);
  const made = elementId === null ? guideItem(p, '') : itemFrom(p, elementId);
  if (!made) return;
  const next = renewed(await loadProject(itemId), made);
  await takeAssets(itemId, p.id, filesOf(next));
  await saveProject(next);
  open.update((x) => linkedTo(x, elementId, { id: next.id, mark: markOf(next) }));
  await refreshLibrary();
}

/** The item, once its pictures are with the cartoon. */
export async function fetchItem(projectId: string, itemId: string): Promise<Project> {
  const item = await loadProject(itemId);
  await takeAssets(projectId, itemId, filesOf(item));
  return item;
}

/** Copies an item into the open cartoon: as something new, or with `into` in place of what that looks like now. Answers with its id there. */
export async function takeItem(open: OpenProject, itemId: string, into?: string, then: (p: Project, id: string) => Project = (p) => p): Promise<string> {
  const item = await fetchItem(now(open).id, itemId);
  let id = '';
  open.update((p) => {
    if (item.item?.kind === 'guide') return withGuide(p, item);
    // It may have been deleted meanwhile.
    if (into !== undefined && !findElement(p, into)) return p;
    const made = bringIn(p, item, into);
    id = made.id;
    return then(made.project, made.id);
  });
  return id;
}

/** Copies an item into a cartoon that is not open. */
export async function sendTo(cartoonId: string, itemId: string): Promise<void> {
  const [cartoon, item] = [await loadProject(cartoonId), await fetchItem(cartoonId, itemId)];
  await saveProject(item.item?.kind === 'guide' ? withGuide(cartoon, item) : bringIn(cartoon, item).project);
}

/** Makes a new item that starts as a copy of another. */
export async function extendItem(itemId: string): Promise<string> {
  const item = await loadProject(itemId);
  const next = extended(item);
  await store(next, itemId);
  await refreshLibrary();
  return next.id;
}

export const LIBRARY_ADDRESS = '#/library';
export const itemAddress = (id: string) => `/library/${id}`;
