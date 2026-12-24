/** Library items in place of what a script would have made new. Copies wait in the cartoon under the ids the script gave them. */
import type { ScriptReply } from '../ai/replies';
import { removeElement, updateElement } from '../document/edit';
import { entriesOf, markFor } from '../document/linked';
import type { Element, Project, Script, ScriptMark } from '../document/schema';
import { setStory } from '../document/storyboard';
import { makePlace } from '../document/templates';
import { findElement } from '../elements';
import { bringIn } from './bring';
import { bare, type LibraryEntry, mainOf } from './items';

export type Taken = NonNullable<ScriptReply['library']>[number];

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const setMark = (p: Project, mark: ScriptMark): Project => {
  const script = p.story?.script;
  return script ? setStory(p, { script: { ...script, library: [...(script.library ?? []).filter((m) => m.for !== mark.for), mark] } }) : p;
};

/** Whether scenes show it, by itself or in their background. */
const inScenes = (p: Project, id: string) => p.scenes.some((s) => s.placeId === id || s.placed.some((c) => c.elementId === id))
  || p.elements.some((e) => e.kind === 'place' && e.pieces.some((x) => x.elementId === id));

/** What is worn differently from the item has to be drawn, so what the item wears there goes. */
function dressed(e: Element, wears: Script['characters'][number]['wears']): Element {
  if (e.kind !== 'character' || !wears) return e;
  const parts = { ...e.parts };
  for (const slot of ['top', 'hat'] as const) if (wears[slot]?.trim() && !same(wears[slot], e.wears?.[slot] ?? '')) delete parts[slot];
  const { parts: _, ...rest } = e;
  return { ...rest, wears: { ...e.wears, ...wears }, ...(Object.keys(parts).length ? { parts } : {}) };
}
/** Changes what someone from the library wears in this cartoon. */
export const dress = (p: Project, id: string, wears: NonNullable<Script['characters'][number]['wears']>): Project =>
  updateElement(p, id, 'character', (e) => { const next = dressed(e, wears); return next.kind === 'character' ? { ...next, wears } : e; });

/** Has an item take the place of something in the script. The script keeps the writer's own words, to go back to. */
export function fillFrom(p: Project, id: string, item: Project, way: 'use' | 'extend', { why, change }: { why?: string; change?: string } = {}): Project {
  const script = p.story?.script;
  const entry = script && entriesOf(script).find((x) => x.id === id);
  if (!entry || mainOf(item)?.kind !== entry.kind) return p;
  const made = bringIn(p, item, id).project;
  const wears = script.characters.find((c) => c.id === id)?.wears;
  const elements = made.elements.map((e): Element => {
    if (e.id !== id) return e;
    const { change: _, ...rest } = e as Element & { change?: string };
    const next = { ...rest, name: entry.name || e.name } as Element;
    if (way === 'use') return next;
    return next.kind === 'character' ? dressed(next, wears) : { ...next, ...(change?.trim() ? { change: change.trim().slice(0, 500) } : {}) } as Element;
  });
  return setMark({ ...made, elements, story: p.story }, { for: id, item: item.id, way, ...(why?.trim() ? { why: why.trim().slice(0, 300) } : {}) });
}

/** Takes a copy out of the cartoon again, with the things that came with it. What scenes show already waits to be made instead. */
function without(p: Project, id: string): Project {
  const e = findElement(p, id);
  if (!e?.from) return p;
  const kept = new Set(p.story?.script ? entriesOf(p.story.script).map((x) => x.id) : []);
  const parts = e.kind === 'place' ? e.pieces.map((x) => x.elementId) : [];
  let next = p;
  if (inScenes(p, id)) {
    next = { ...p, elements: p.elements.map((x) => {
      if (x.id !== id) return x;
      if (x.kind === 'thing') { const { assetId: _, drawing: __, art: ___, ...rest } = bare(x); return { ...rest, scripted: true }; }
      if (x.kind === 'picture') { const { assetId: _, ...rest } = bare(x); return { ...rest, scripted: true }; }
      if (x.kind === 'character') { const { parts: _, ...rest } = bare(x); return rest; }
      return x.kind === 'place' ? { ...bare(x), base: makePlace({ kind: 'color', sky: '#dfe6ee', ground: '#c3ccd6' }).base, pieces: [] } : x;
    }) };
  } else next = removeElement(p, id);
  for (const part of new Set(parts)) if (!kept.has(part) && !inScenes(next, part)) next = removeElement(next, part);
  return next;
}
/** Has it made new after all, from the writer's description. */
export function makeNew(p: Project, id: string): Project {
  const mark = markFor(p.story?.script, id);
  return mark ? setMark(without(p, id), { ...mark, way: 'new' }) : p;
}

/** Removes copies that a rewritten script no longer asks for and no scene shows. */
export function withoutDropped(p: Project, before: Script | null | undefined): Project {
  const now = new Set(p.story?.script ? entriesOf(p.story.script).map((x) => x.id) : []);
  return (before?.library ?? []).filter((m) => !now.has(m.for) && !inScenes(p, m.for)).reduce((x, m) => without(x, m.for), p);
}

/** What the writer took from the library, as far as that is there and is what it is taken for. What was decided before stays decided. */
export function picksIn(p: Project, picks: Taken[], offered: LibraryEntry[]): { id: string; entry: LibraryEntry; pick: Taken }[] {
  const script = p.story?.script;
  if (!script) return [];
  /** Pieces only count in a place that is built from them, and one from the library brings its own. */
  const loose = new Set([...(script.items ?? []).map((x) => x.id), ...(script.places ?? []).flatMap((x) => {
    const taken = markFor(script, x.id) ? markFor(script, x.id)!.way !== 'new' : picks.some((y) => same(y.name, x.name) && offered[Math.round(y.item) - 1]?.kind === 'place');
    return x.way === 'pieces' && !taken ? x.pieces.map((y) => y.id) : [];
  })]);
  const known = entriesOf(script).filter((x) => x.kind !== 'thing' || loose.has(x.id));
  const found: { id: string; entry: LibraryEntry; pick: Taken }[] = [];
  for (const pick of picks) {
    const entry = offered[Math.round(pick.item) - 1];
    const to = entry && known.find((x) => x.kind === entry.kind && same(x.name, pick.name) && !found.some((f) => f.id === x.id));
    if (!to || found.some((f) => f.entry === entry)) continue;
    const mark = markFor(script, to.id);
    if (mark && !(mark.item === entry.id && mark.way === 'use' && pick.way === 'extend')) continue;
    found.push({ id: to.id, entry, pick });
  }
  return found;
}
