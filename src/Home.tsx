import { useCallback, useEffect, useState } from 'react';
import { AiSettings } from './ai/AiSettings';
import { createProject, duplicateProject, listProjects, type ProjectSummary, removeProject, restoreProject } from './api';
import { blankProject, starterProject, storyProject, UNTITLED } from './document/templates';
import { Icon } from './Icon';
import { drawPosters, knownPoster } from './pictures';
import { formatOf, RESOLUTIONS, SHAPES, type Resolution, type Shape } from './project';

interface Props {
  onOpen: (id: string) => void;
  onSyncTest: (shape: Shape, resolution: Resolution) => void;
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

export function Home({ onOpen, onSyncTest }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [removed, setRemoved] = useState<ProjectSummary | null>(null);
  const [name, setName] = useState('');
  const [shape, setShape] = useState<Shape>('vertical');
  const [resolution, setResolution] = useState<Resolution>(1080);
  const [start, setStart] = useState<'idea' | 'sample' | 'blank'>('idea');
  const [showAi, setShowAi] = useState(false);
  const [, setDrawn] = useState(0);
  const { width, height } = formatOf({ shape, resolution });

  const refresh = useCallback(async () => setProjects(await listProjects()), []);
  useEffect(() => { refresh().catch((reason) => setError(message(reason))); }, [refresh]);

  useEffect(() => {
    if (!projects) return;
    const stop = new AbortController();
    void drawPosters(projects, () => { if (!stop.signal.aborted) setDrawn((n) => n + 1); }, stop.signal);
    return () => stop.abort();
  }, [projects]);

  const run = async (work: () => Promise<unknown>) => {
    setBusy(true);
    setError('');
    try {
      await work();
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  const create = () => run(async () => {
    const make = { idea: storyProject, sample: starterProject, blank: blankProject }[start];
    const project = make({ name: name.trim() || UNTITLED, shape, resolution });
    await createProject(project);
    onOpen(project.id);
  });

  return (
    <main className="home">
      <header>
        <h1>2D Cartoon Studio</h1>
        <button onClick={() => setShowAi(true)}><Icon name="ai" />AI settings</button>
      </header>
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="home-columns">
        <form className="setup" onSubmit={(e) => { e.preventDefault(); void create(); }}>
          <h2>New cartoon</h2>
          <label className="f">
            <span>Name</span>
            <input type="text" value={name} placeholder="Untitled cartoon" maxLength={80} onChange={(e) => setName(e.target.value)} />
          </label>
          <fieldset>
            <legend>Shape</legend>
            <div className="shapes">
              {(Object.keys(SHAPES) as Shape[]).map((key) => (
                <label key={key} className="pick" title={SHAPES[key].hint}>
                  <input type="radio" name="shape" checked={shape === key} onChange={() => setShape(key)} />
                  <span className="frame"><i style={{ aspectRatio: SHAPES[key].ratio.join(' / ') }} data-shape={key} /></span>
                  <b>{SHAPES[key].label}</b>
                  <small>{SHAPES[key].ratio.join(':')}</small>
                </label>
              ))}
            </div>
            <p className="note">{SHAPES[shape].hint}</p>
          </fieldset>
          <label className="f">
            <span>Resolution</span>
            <select value={resolution} onChange={(e) => setResolution(Number(e.target.value) as Resolution)}>
              {Object.entries(RESOLUTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <fieldset>
            <legend>Start with</legend>
            <div className="starts">
              <label className="pick whole">
                <input type="radio" name="start" checked={start === 'idea'} onChange={() => setStart('idea')} />
                <b>An idea</b><small>AI writes and stages it, and you approve each step</small>
              </label>
              <label className="pick">
                <input type="radio" name="start" checked={start === 'sample'} onChange={() => setStart('sample')} />
                <b>A sample</b><small>Two finished scenes to change</small>
              </label>
              <label className="pick">
                <input type="radio" name="start" checked={start === 'blank'} onChange={() => setStart('blank')} />
                <b>An empty scene</b><small>Two characters, no clips</small>
              </label>
            </div>
          </fieldset>
          <button className="primary" disabled={busy}>Create cartoon</button>
          <p className="note">{width} × {height} pixels, 30 frames per second</p>
        </form>

        <section className="gallery" aria-label="Your cartoons">
          <h2>Your cartoons</h2>
          {projects?.length === 0 && <p className="note">Cartoons you make will show up here.</p>}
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
                  <button
                    className="quiet" disabled={busy} title="Duplicate" aria-label={`Duplicate ${p.name}`}
                    onClick={() => run(async () => { await duplicateProject(p.id); await refresh(); })}
                  >
                    <Icon name="copy" />
                  </button>
                  <button
                    className="quiet" disabled={busy} title="Delete" aria-label={`Delete ${p.name}`}
                    onClick={() => run(async () => { await removeProject(p.id); setRemoved(p); await refresh(); })}
                  >
                    <Icon name="trash" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </section>
      </div>
      <p className="foot">
        <button type="button" className="link" onClick={() => onSyncTest(shape, resolution)}>Open the sound and picture sync test</button>
      </p>
      {showAi && <AiSettings onClose={() => setShowAi(false)} />}
      {removed && (
        <div className="toasts">
          <p role="status">
            Deleted “{removed.name}”.
            <button className="link" onClick={() => run(async () => { await restoreProject(removed.id); setRemoved(null); await refresh(); })}>Undo</button>
            <button className="quiet" onClick={() => setRemoved(null)} aria-label="Dismiss"><Icon name="close" /></button>
          </p>
        </div>
      )}
    </main>
  );
}
