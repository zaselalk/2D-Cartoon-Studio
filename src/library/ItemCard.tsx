/** Library items as cards, and how they are looked for. */
import { type ReactNode, useEffect, useState } from 'react';
import { LIBRARY_KINDS } from '../document/schema';
import { Icon, type IconName } from '../Icon';
import { drawPosters, knownPoster } from '../pictures';
import { SHAPES } from '../project';
import { having, type LibraryEntry, type LibraryKind, sameStyle } from './items';

export const KIND_NAMES: Record<LibraryKind, [one: string, many: string, icon: IconName]> = {
  character: ['Character', 'Characters', 'character'], thing: ['Thing', 'Things', 'thing'], place: ['Place', 'Places', 'scene'], picture: ['Picture', 'Pictures', 'picture'], guide: ['Art guide', 'Art guides', 'style'],
};

/** Draws what is not drawn yet, and draws the list again as each arrives. */
export function usePosters(entries: LibraryEntry[] | undefined): void {
  const [, setDrawn] = useState(0);
  useEffect(() => {
    if (!entries?.length) return;
    const stop = new AbortController();
    void drawPosters(entries.filter((e) => e.kind !== 'guide'), () => { if (!stop.signal.aborted) setDrawn((n) => n + 1); }, stop.signal);
    return () => stop.abort();
  }, [entries]);
}

/** What a search and a choice of kind leave of the library. */
export function useSearch(entries: LibraryEntry[], kinds: readonly LibraryKind[] = LIBRARY_KINDS): { found: LibraryEntry[]; fields: ReactNode } {
  const [words, setWords] = useState('');
  const [kind, setKind] = useState<LibraryKind | null>(null);
  const offered = kinds.filter((k) => entries.some((e) => e.kind === k));
  const inKinds = entries.filter((e) => kinds.includes(e.kind) && (kind === null || !offered.includes(kind) || e.kind === kind));
  return {
    found: words.trim() ? having(words, inKinds) : inKinds,
    fields: (
      <div className="find-items">
        <input type="search" aria-label="Search the library" placeholder="Search by name or what it looks like" value={words} onChange={(e) => setWords(e.target.value)} />
        {offered.length > 1 && (
          <div className="buttons" role="group" aria-label="Kind">
            {[null, ...offered].map((k) => <button key={k ?? 'all'} className={k === kind ? 'chosen' : ''} aria-pressed={k === kind} onClick={() => setKind(k)}>{k ? KIND_NAMES[k][1] : 'All'}</button>)}
          </div>
        )}
      </div>
    ),
  };
}

export function ItemPicture({ entry }: { entry: LibraryEntry }) {
  const poster = knownPoster(entry);
  const [w, h] = SHAPES[entry.shape].ratio;
  return (
    <span className="poster" style={{ aspectRatio: entry.kind === 'guide' ? 1 : `${w} / ${h}` }}>
      {entry.kind === 'guide'
        ? <span className="swatches">{entry.colors?.length ? entry.colors.map((c, i) => <i key={i} style={{ background: c }} />) : <Icon name="style" />}</span>
        : poster && <img src={poster} alt="" />}
    </span>
  );
}

/** `style` is that of the cartoon it is for. */
export function ItemCard({ entry, style, title, onClick, disabled, children }: { entry: LibraryEntry; style?: string; title: string; onClick: () => void; disabled?: boolean; children?: ReactNode }) {
  return (
    <li>
      <button className="open" title={title} disabled={disabled} onClick={onClick}>
        <ItemPicture entry={entry} />
        <b>{entry.name}</b>
        <small>{KIND_NAMES[entry.kind][0]}{entry.origin && `, extends “${entry.origin.name}”`}{!entry.made && ', not made yet'}</small>
        {entry.about && <small className="item-about">{entry.about}</small>}
        {style !== undefined && entry.kind !== 'guide' && !sameStyle(entry, { style }) && <small className="other-style" title={`Drawn like this: ${entry.style}`}>Another art style</small>}
      </button>
      {children}
    </li>
  );
}
