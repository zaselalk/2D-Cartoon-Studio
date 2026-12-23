import { useEffect, useState } from 'react';
import { createProject, listProjects, type ProjectSummary } from './api';
import { starterProject } from './document/templates';
import { formatOf, RESOLUTIONS, SHAPES, type Resolution, type Shape } from './project';

interface Props {
  onOpen: (id: string) => void;
  onSyncTest: (shape: Shape, resolution: Resolution) => void;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function Home({ onOpen, onSyncTest }: Props) {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [shape, setShape] = useState<Shape>('vertical');
  const [resolution, setResolution] = useState<Resolution>(1080);
  const { width, height } = formatOf({ shape, resolution });

  useEffect(() => {
    let cancelled = false;
    listProjects().then(
      (found) => { if (!cancelled) setProjects(found); },
      (reason) => { if (!cancelled) setError(message(reason)); },
    );
    return () => { cancelled = true; };
  }, []);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const project = starterProject({ name: name.trim() || 'Untitled cartoon', shape, resolution });
      await createProject(project);
      onOpen(project.id);
    } catch (reason) {
      setError(message(reason));
      setBusy(false);
    }
  };

  return (
    <main className="home">
      {error && <p className="bad" role="alert">{error}</p>}
      {projects && projects.length > 0 && (
        <section className="projects">
          <h2>Your cartoons</h2>
          <ul>
            {projects.map((p) => (
              <li key={p.id}>
                <button onClick={() => onOpen(p.id)}>
                  <b>{p.name}</b>
                  <small>{SHAPES[p.shape].label}, {p.resolution === 2160 ? '4K' : `${p.resolution}p`}</small>
                  <small>{new Date(p.updatedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })}</small>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <form className="setup" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <h1>New cartoon</h1>
        <label className="field">
          Name
          <input type="text" value={name} placeholder="Untitled cartoon" maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <fieldset>
          <legend>Shape</legend>
          <div className="shapes">
            {(Object.keys(SHAPES) as Shape[]).map((key) => (
              <label key={key} className="shape">
                <input type="radio" name="shape" checked={shape === key} onChange={() => setShape(key)} />
                <span className="frame"><i style={{ aspectRatio: SHAPES[key].ratio.join(' / ') }} data-shape={key} /></span>
                <b>{SHAPES[key].label}</b>
                <small>{SHAPES[key].hint}</small>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="field">
          Resolution
          <select value={resolution} onChange={(e) => setResolution(Number(e.target.value) as Resolution)}>
            {Object.entries(RESOLUTIONS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        <div className="actions">
          <span>{width} × {height} pixels, 30 fps</span>
          <button className="primary" disabled={busy}>Create</button>
        </div>
      </form>
      <p className="foot">
        <button type="button" className="link" onClick={() => onSyncTest(shape, resolution)}>Open the sound and picture sync test</button>
      </p>
    </main>
  );
}
