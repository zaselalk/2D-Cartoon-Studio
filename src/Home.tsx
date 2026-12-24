import { useCallback, useEffect, useState } from 'react';
import { AiSettings } from './ai/AiSettings';
import { duplicateProject, listProjects, type ProjectSummary, removeProject, restoreProject } from './api';
import { WaitButton } from './Busy';
import { Icon } from './Icon';
import { NewCartoon } from './NewCartoon';
import { drawPosters, knownPoster } from './pictures';
import { SHAPES } from './project';

interface Props {
  onOpen: (id: string) => void;
  onUsage: () => void;
  onLibrary: () => void;
  onSyncTest: () => void;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

function when(iso: string): string {
  const date = new Date(iso);
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(date).setHours(0, 0, 0, 0)) / 86_400_000);
  const time = date.toLocaleTimeString(undefined, { timeStyle: 'short' });
  if (days === 0) return `Today, ${time}`;
  if (days === 1) return `Yesterday, ${time}`;
  return date.toLocaleDateString(undefined, { dateStyle: 'medium' });
}

export function Home({ onOpen, onUsage, onLibrary, onSyncTest }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  /** What is being done, and to which cartoon. */
  const [busy, setBusy] = useState('');
  const [removed, setRemoved] = useState<ProjectSummary | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [showAi, setShowAi] = useState(false);
  const [, setDrawn] = useState(0);

  const refresh = useCallback(async () => setProjects(await listProjects()), []);
  useEffect(() => { refresh().catch((reason) => setError(message(reason))); }, [refresh]);

  useEffect(() => {
    if (!projects) return;
    const stop = new AbortController();
    void drawPosters(projects, () => { if (!stop.signal.aborted) setDrawn((n) => n + 1); }, stop.signal);
    return () => stop.abort();
  }, [projects]);

  const run = async (what: string, work: () => Promise<unknown>) => {
    setBusy(what);
    setError('');
    try {
      await work();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy('');
    }
  };

  return (
    <main className="home">
      <header>
        <h1>2D Cartoon Studio</h1>
        <div className="buttons">
          <button onClick={onLibrary}><Icon name="library" />Library</button>
          <button onClick={onUsage}>AI usage</button>
          <button onClick={() => setShowAi(true)}><Icon name="ai" />AI services</button>
          <button className="primary" onClick={() => setShowNew(true)}><Icon name="plus" />New cartoon</button>
        </div>
      </header>
      {error && <p className="bad" role="alert">{error}</p>}
      <section className="gallery" aria-label="Your cartoons">
        <h2>Your cartoons</h2>
        {projects?.length === 0 && (
          <div className="empty">
            <p className="note">Cartoons you make will show up here.</p>
            <button className="primary" onClick={() => setShowNew(true)}><Icon name="plus" />Make your first cartoon</button>
          </div>
        )}
        <ul>
          {projects?.map((p) => (
            <li key={p.id} style={{ width: 224 * (SHAPES[p.shape].ratio[0] / SHAPES[p.shape].ratio[1]) + 14 }}>
              <button className="open" onClick={() => onOpen(p.id)}>
                <span className="poster" style={{ aspectRatio: SHAPES[p.shape].ratio.join(' / ') }}>{knownPoster(p) && <img src={knownPoster(p)} alt="" />}</span>
                <b>{p.name}</b>
                <small>{SHAPES[p.shape].label}, {p.resolution === 2160 ? '4K' : `${p.resolution}p`}</small>
                <small>{when(p.updatedAt)}</small>
              </button>
              <span className="card-tools">
                <WaitButton
                  waiting={busy === `duplicate ${p.id}`} className="quiet" disabled={!!busy} title="Duplicate" aria-label={`Duplicate ${p.name}`}
                  onClick={() => run(`duplicate ${p.id}`, async () => { await duplicateProject(p.id); await refresh(); })}
                >
                  <Icon name="copy" />
                </WaitButton>
                <WaitButton
                  waiting={busy === `delete ${p.id}`} className="quiet" disabled={!!busy} title="Delete" aria-label={`Delete ${p.name}`}
                  onClick={() => run(`delete ${p.id}`, async () => { await removeProject(p.id); setRemoved(p); await refresh(); })}
                >
                  <Icon name="trash" />
                </WaitButton>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <p className="foot">
        <button type="button" className="link" onClick={onSyncTest}>Open the sound and picture sync test</button>
      </p>
      {showNew && <NewCartoon onClose={() => setShowNew(false)} onOpen={onOpen} />}
      {showAi && <AiSettings onClose={() => setShowAi(false)} />}
      {removed && (
        <div className="toasts">
          <p role="status">
            Deleted “{removed.name}”.
            <WaitButton waiting={busy === 'restore'} className="link" onClick={() => run('restore', async () => { await restoreProject(removed.id); setRemoved(null); await refresh(); })}>Undo</WaitButton>
            <button className="quiet" onClick={() => setRemoved(null)} aria-label="Dismiss"><Icon name="close" /></button>
          </p>
        </div>
      )}
    </main>
  );
}
