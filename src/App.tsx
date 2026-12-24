import { useEffect, useState } from 'react';
import { withOwnModels } from './ai/choices';
import { queueOf } from './ai/queue';
import { tasksOf } from './ai/tasks';
import { USAGE_ADDRESS, UsagePage } from './ai/UsagePage';
import { loadAi, loadProject } from './api';
import { syncTestProject } from './document/templates';
import { Home } from './Home';
import { OpenProject } from './projectStore';
import { Story } from './story/Story';
import { Studio } from './Studio';

/** The address says which project is open, so reloading or bookmarking comes back to it. */
const projectInAddress = () => /^#\/project\/([a-z0-9-]+)$/.exec(location.hash)?.[1] ?? null;
const usageInAddress = () => location.hash === USAGE_ADDRESS;

const isWorking = (open: OpenProject) => tasksOf(open).anyRunning() || queueOf(open).isBusy();

export function App() {
  const [id, setId] = useState(projectInAddress);
  const [usage, setUsage] = useState(usageInAddress);
  const [open, setOpen] = useState<OpenProject | null>(null);
  const [error, setError] = useState('');
  const [view, setView] = useState<'story' | 'editor'>('editor');

  useEffect(() => {
    const onHash = () => {
      setUsage(usageInAddress());
      // Looking at the usage keeps the cartoon open, so that AI can go on working on it.
      if (!usageInAddress()) setId(projectInAddress());
    };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);

  useEffect(() => {
    setError('');
    if (!id) return;
    let cancelled = false;
    let opened: OpenProject | null = null;
    // Without the AI settings a cartoon from before still opens. It takes over its models the next time.
    loadProject(id).then(async (project) => (project.ownModels ? project : loadAi().then((ai) => withOwnModels(project, ai), () => project))).then(
      (project) => {
        if (cancelled) return;
        opened = new OpenProject(project);
        setView(project.story && project.story.step !== 'done' ? 'story' : 'editor');
        setOpen(opened);
      },
      (reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : String(reason)); },
    );
    return () => {
      cancelled = true;
      if (opened) {
        tasksOf(opened).cancelAll();
        queueOf(opened).end();
      }
      void opened?.flush();
      setOpen(null);
    };
  }, [id]);

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (!open?.persistent || (open.getState().save.kind === 'saved' && !isWorking(open))) return;
      void open.flush();
      event.preventDefault();
    };
    addEventListener('beforeunload', warn);
    return () => removeEventListener('beforeunload', warn);
  }, [open]);

  const goHome = async () => {
    if (open && isWorking(open) && !confirm('AI is still working on this cartoon. Leave anyway and stop it? Voices and art that are not finished can be taken up again the next time.')) return;
    await open?.flush();
    if (open?.getState().save.kind === 'error' && !confirm('Your latest changes could not be saved. Leave anyway and lose them?')) return;
    setOpen(null);
    location.hash = '';
  };

  if (usage) {
    return <UsagePage back={id ? 'Back to the cartoon' : 'All cartoons'} onBack={() => { location.hash = id ? `/project/${id}` : ''; }} />;
  }
  if (open) {
    const { id: key, story } = open.getState().project;
    if (story && view === 'story') return <Story key={key} open={open} onClose={goHome} onEdit={() => setView('editor')} />;
    return <Studio key={key} open={open} onClose={goHome} onStory={story && (() => setView('story'))} />;
  }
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
      onUsage={() => { location.hash = USAGE_ADDRESS; }}
      onSyncTest={() => setOpen(new OpenProject(syncTestProject('vertical', 1080), false))}
    />
  );
}
