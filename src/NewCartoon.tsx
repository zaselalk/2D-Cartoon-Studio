import { useEffect, useRef, useState } from 'react';
import { createProject } from './api';
import { WaitButton } from './Busy';
import { Dialog } from './Dialog';
import { blankProject, starterProject, storyProject, UNTITLED } from './document/templates';
import { formatOf, RESOLUTIONS, SHAPES, type Resolution, type Shape } from './project';

const MAKE = { idea: storyProject, sample: starterProject, blank: blankProject };

/** Asks for a name, a size and a way to start, then makes the cartoon and opens it. */
export function NewCartoon({ onClose, onOpen }: { onClose: () => void; onOpen: (id: string) => void }) {
  const [name, setName] = useState('');
  const [shape, setShape] = useState<Shape>('vertical');
  const [resolution, setResolution] = useState<Resolution>(1080);
  const [start, setStart] = useState<keyof typeof MAKE>('idea');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const { width, height } = formatOf({ shape, resolution });
  const nameBox = useRef<HTMLInputElement>(null);
  // Opening the window puts the focus on its close button, so this has to come after.
  useEffect(() => nameBox.current?.focus(), []);

  const create = async () => {
    setBusy(true);
    setError('');
    try {
      const project = MAKE[start]({ name: name.trim() || UNTITLED, shape, resolution });
      await createProject(project);
      onOpen(project.id);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : String(reason));
      setBusy(false);
    }
  };

  return (
    <Dialog title="New cartoon" onClose={() => { if (!busy) onClose(); }}>
      <form className="setup" onSubmit={(e) => { e.preventDefault(); void create(); }}>
        <label className="f">
          <span>Name</span>
          <input ref={nameBox} type="text" value={name} placeholder={UNTITLED} maxLength={80} onChange={(e) => setName(e.target.value)} />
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
        {error && <p className="bad" role="alert">{error}</p>}
        <div className="setup-end">
          <p className="note">{width} × {height} pixels, 30 frames per second</p>
          <WaitButton waiting={busy} className="primary">Create cartoon</WaitButton>
        </div>
      </form>
    </Dialog>
  );
}
