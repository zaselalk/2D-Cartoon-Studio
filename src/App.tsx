import { useEffect, useState } from 'react';
import { loadProject } from './api';
import { syncTestProject } from './document/templates';
import { Home } from './Home';
import { OpenProject } from './projectStore';
import { Studio } from './Studio';

/** The address says which project is open, so reloading or bookmarking comes back to it. */
const projectInAddress = () => /^#\/project\/([a-z0-9-]+)$/.exec(location.hash)?.[1] ?? null;

export function App() {
  const [id, setId] = useState(projectInAddress);
  const [open, setOpen] = useState<OpenProject | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const onHash = () => setId(projectInAddress());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    setError('');
    if (!id) return;
    let cancelled = false;
    let opened: OpenProject | null = null;
    loadProject(id).then(
      (project) => {
        if (cancelled) return;
        opened = new OpenProject(project);
        setOpen(opened);
      },
      (reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)); },
    );
    return () => {
      cancelled = true;
      void opened?.flush();
      setOpen(null);
    };
  }, [id]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!open?.persistent || open.getState().save.kind === 'saved') return;
      void open.flush();
      event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [open]);

  const goHome = async () => {
    await open?.flush();
    if (open?.getState().save.kind === 'error' && !confirm('Your latest changes could not be saved. Leave anyway and lose them?')) return;
    setOpen(null);
    location.hash = '';
  };

  if (open) return <Studio key={open.getState().project.id} open={open} onClose={goHome} />;
  if (id) {
    return (
      <main className="home">
        {error ? <><p className="bad" role="alert">{error}</p><button onClick={goHome}>All cartoons</button></> : <p>Opening…</p>}
      </main>
    );
  }
  return (
    <Home
      onOpen={(opened) => { location.hash = `/project/${opened}`; }}
      onSyncTest={(shape, resolution) => setOpen(new OpenProject(syncTestProject(shape, resolution), false))}
    />
  );
}
