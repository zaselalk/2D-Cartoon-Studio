import { useEffect, useState } from 'react';
import { listProjects, type ProjectSummary, removeProject, restoreProject } from '../api';
import { WaitButton } from '../Busy';
import { Dialog } from '../Dialog';
import { Icon } from '../Icon';
import type { LibraryEntry } from './items';
import { ItemCard, usePosters, useSearch } from './ItemCard';
import { Meaning } from './Meaning';
import { extendItem, refreshLibrary, sendTo, useLibrary } from './store';

/** Everything that was saved to be used again. */
export function LibraryPage({ onBack, onOpen, onCartoon }: { onBack: () => void; onOpen: (itemId: string) => void; onCartoon: (id: string) => void }) {
  const { value, error } = useLibrary();
  const { found, fields } = useSearch(value ?? []);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const [removed, setRemoved] = useState<LibraryEntry | null>(null);
  const [sending, setSending] = useState<LibraryEntry | null>(null);
  usePosters(value);
  const run = async (what: string, work: () => Promise<unknown>) => {
    setBusy(what);
    setProblem('');
    try {
      await work();
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  };
  return (
    <main className="home library">
      <header>
        <button className="quiet" onClick={onBack}><Icon name="back" />All cartoons</button>
        <h1>Library</h1>
      </header>
      <p className="note">Characters, things, places, pictures and art guides to use in any cartoon. Every cartoon gets its own copy, so changing something here changes nothing you have made.</p>
      {(error || problem) && <p className="bad" role="alert">{problem || error}</p>}
      {!value ? !error && <p className="note">Loading…</p> : value.length === 0 ? (
        <div className="empty">
          <p className="note">Nothing is saved yet. Open a cartoon, select a character, thing, place or picture, and press “Save to library” in its settings.</p>
          <button className="primary" onClick={onBack}>All cartoons</button>
        </div>
      ) : (
        <>
          {fields}
          <Meaning count={value.length} />
          <ul className="items">
            {found.map((e) => (
              <ItemCard key={e.id} entry={e} title={`Customize ${e.name}`} onClick={() => onOpen(e.id)}>
                <span className="item-tools">
                  <button disabled={!!busy} onClick={() => setSending(e)} title="Copy it into a cartoon as it is">Use</button>
                  <WaitButton waiting={busy === `extend ${e.id}`} disabled={!!busy} title="Make a new one that starts as a copy of this" onClick={() => void run(`extend ${e.id}`, async () => onOpen(await extendItem(e.id)))}>Extend</WaitButton>
                  <WaitButton
                    waiting={busy === `delete ${e.id}`} className="quiet" disabled={!!busy} title="Delete" aria-label={`Delete ${e.name}`}
                    onClick={() => void run(`delete ${e.id}`, async () => { await removeProject(e.id); setRemoved(e); await refreshLibrary(); })}
                  >
                    <Icon name="trash" />
                  </WaitButton>
                </span>
              </ItemCard>
            ))}
          </ul>
          {found.length === 0 && <p className="note">Nothing like that. Try fewer or other words.</p>}
        </>
      )}
      {sending && <SendDialog entry={sending} onClose={() => setSending(null)} onSent={onCartoon} />}
      {removed && (
        <div className="toasts">
          <p role="status">
            Deleted “{removed.name}”. Cartoons that have it keep their copy.
            <WaitButton waiting={busy === 'restore'} className="link" onClick={() => void run('restore', async () => { await restoreProject(removed.id); setRemoved(null); await refreshLibrary(); })}>Undo</WaitButton>
            <button className="quiet" onClick={() => setRemoved(null)} aria-label="Dismiss"><Icon name="close" /></button>
          </p>
        </div>
      )}
    </main>
  );
}

function SendDialog({ entry, onClose, onSent }: { entry: LibraryEntry; onClose: () => void; onSent: (cartoonId: string) => void }) {
  const [cartoons, setCartoons] = useState<ProjectSummary[] | null>(null);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const failed = (reason: unknown) => setProblem(reason instanceof Error ? reason.message : String(reason));
  useEffect(() => { listProjects().then(setCartoons, failed); }, []);
  return (
    <Dialog title={`Use “${entry.name}” in`} onClose={onClose}>
      <p className="note">{entry.kind === 'guide' ? 'It takes the place of the art guide and drawing style there. Pictures that are made already stay as they are.' : 'The cartoon gets a copy, under “Not in this scene”. From there you bring it into a scene.'}</p>
      {problem && <p className="bad" role="alert">{problem}</p>}
      {cartoons?.length === 0 && <p className="note">There are no cartoons yet.</p>}
      <ul className="cartoons">
        {cartoons?.map((c) => (
          <li key={c.id}><WaitButton waiting={busy === c.id} disabled={!!busy} onClick={() => { setBusy(c.id); sendTo(c.id, entry.id).then(() => onSent(c.id), (reason) => { failed(reason); setBusy(''); }); }}>{c.name}</WaitButton></li>
        ))}
      </ul>
    </Dialog>
  );
}
