import { useMemo, useState } from 'react';
import { Dialog } from '../Dialog';
import { byWords, type LibraryEntry, type LibraryKind } from './items';
import { ItemCard, KIND_NAMES, usePosters, useSearch } from './ItemCard';
import { useLibrary } from './store';

/** A window to choose something from the library in. It closes once that is there. */
export function ChooseItem({ kinds, style, like, onChoose, onClose }: {
  kinds: LibraryKind[]; /** The art style of the cartoon, to say which items have another one. */ style?: string; /** What it is for, to show the likeliest first. */ like?: string; onChoose: (entry: LibraryEntry) => Promise<unknown>; onClose: () => void;
}) {
  const { value, error } = useLibrary();
  const sorted = useMemo(() => { const first = like && value ? byWords(like, value) : []; return [...first, ...(value ?? []).filter((e) => !first.includes(e))]; }, [value, like]);
  const { found, fields } = useSearch(sorted, kinds);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  usePosters(value);
  const any = value?.some((e) => kinds.includes(e.kind));
  const only = kinds.length === 1 ? KIND_NAMES[kinds[0]] : null;
  const choose = async (entry: LibraryEntry) => {
    setBusy(entry.id);
    setProblem('');
    try {
      await onChoose(entry);
      onClose();
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
      setBusy('');
    }
  };
  return (
    <Dialog title="From the library" onClose={onClose} wide>
      <p className="note">{only?.[0] === 'Art guide' ? 'Takes the place of the art guide here. ' : 'You get a copy. '}Changing it here leaves the library as it is.</p>
      {(error || problem) && <p className="bad" role="alert">{problem || error}</p>}
      {!value ? !error && <p className="note">Loading…</p> : !any ? (
        <p className="note">{only ? `There are no ${only[1].toLowerCase()} in the library yet.` : 'The library is empty.'} Use “Save to library” on something you like, here or in another cartoon.</p>
      ) : (
        <>
          {fields}
          <ul className="items">
            {found.map((e) => <ItemCard key={e.id} entry={e} style={style} title={`Use ${e.name}`} disabled={!!busy} onClick={() => void choose(e)}>{busy === e.id && <span className="spinner" />}</ItemCard>)}
          </ul>
          {found.length === 0 && <p className="note">Nothing like that. Try fewer or other words.</p>}
        </>
      )}
    </Dialog>
  );
}
