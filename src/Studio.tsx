import { type CSSProperties, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { saveExport } from './api';
import { checkExport, type CheckItem } from './checkExport';
import { FPS, layoutProject, sceneAt } from './document/layout';
import { exportVideo } from './exportVideo';
import { formatOf } from './project';
import { type OpenProject, type SaveState, useOpenProject } from './projectStore';
import { mixSoundtrack } from './soundtrack';
import { Stage } from './stage';

type Status =
  | { kind: 'idle' }
  | { kind: 'exporting'; fraction: number }
  | { kind: 'checking' }
  | { kind: 'done'; url: string; path: string | null; seconds: number; bytes: number; checks: CheckItem[] }
  | { kind: 'error'; message: string };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

const SAVE_LABEL: Record<SaveState['kind'], string> = {
  saved: 'Saved', saving: 'Saving…', unsaved: 'Saving…', error: 'Not saved',
};

export function Studio({ open, onClose }: { open: OpenProject; onClose: () => void }) {
  const { project, save } = useOpenProject(open);
  const { shape, resolution } = project;
  const format = useMemo(() => formatOf({ shape, resolution }), [shape, resolution]);
  const layout = layoutProject(project);
  const { duration } = layout;
  const holder = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const audio = useRef<AudioContext | null>(null);
  const stopSound = useRef<(() => void) | null>(null);
  const playRequest = useRef(0);
  const [wantedTime, setTime] = useState(0);
  const time = Math.min(wantedTime, duration);
  const timeRef = useRef(time);
  timeRef.current = time;
  const [playing, setPlaying] = useState(false);
  const [problem, setProblem] = useState('');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const pause = useCallback(() => {
    playRequest.current += 1;
    stopSound.current?.();
    stopSound.current = null;
    setPlaying(false);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let created: Stage | null = null;
    Stage.create(format).then(
      (made) => {
        if (cancelled) return made.destroy();
        created = made;
        holder.current?.appendChild(made.canvas);
        setStage(made);
      },
      (error) => setProblem(`Could not start the preview: ${message(error)}`),
    );
    return () => {
      cancelled = true;
      created?.canvas.remove();
      created?.destroy();
      setStage(null);
    };
  }, [format]);

  useEffect(() => {
    if (!stage) return;
    // Playing sound was mixed for the old version, so an edit stops it.
    pause();
    let cancelled = false;
    stage.setProject(project).then(
      () => {
        if (cancelled) return;
        setProblem('');
        stage.render(timeRef.current);
      },
      (error) => { if (!cancelled) setProblem(message(error)); },
    );
    return () => { cancelled = true; };
  }, [stage, project, pause]);

  useEffect(() => { stage?.render(time); }, [stage, time]);

  useEffect(() => () => {
    playRequest.current += 1;
    stopSound.current?.();
    void audio.current?.close();
    audio.current = null;
  }, []);

  const play = async () => {
    const request = ++playRequest.current;
    const context = (audio.current ??= new AudioContext());
    setPlaying(true);
    try {
      const [buffer] = await Promise.all([mixSoundtrack(project), context.resume()]);
      if (request !== playRequest.current) return;
      const from = time >= duration - 1 / FPS ? 0 : time;
      const source = new AudioBufferSourceNode(context, { buffer });
      source.connect(context.destination);
      const startedAt = context.currentTime;
      source.start(startedAt, from);
      let raf = 0;
      // The picture follows the sound's clock, so the two cannot drift apart.
      const tick = () => {
        const t = from + Math.max(0, context.currentTime - startedAt - (context.outputLatency || 0));
        setTime(Math.min(t, duration));
        if (t >= duration) return pause();
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
      stopSound.current = () => {
        cancelAnimationFrame(raf);
        source.stop();
      };
    } catch (error) {
      if (request !== playRequest.current) return;
      pause();
      setProblem(message(error));
    }
  };

  const runExport = async () => {
    pause();
    if (status.kind === 'done') URL.revokeObjectURL(status.url);
    setStatus({ kind: 'exporting', fraction: 0 });
    try {
      const { blob, seconds } = await exportVideo(project, (fraction) => setStatus({ kind: 'exporting', fraction }));
      setStatus({ kind: 'checking' });
      const [path, checks] = await Promise.all([
        saveExport(blob, project.name).then((r) => r.path, () => null),
        checkExport(blob, project),
      ]);
      setStatus({ kind: 'done', url: URL.createObjectURL(blob), path, seconds, bytes: blob.size, checks });
    } catch (error) {
      setStatus({ kind: 'error', message: message(error) });
    }
  };

  const busy = status.kind === 'exporting' || status.kind === 'checking';
  const scene = sceneAt(layout, time);
  return (
    <main>
      <header>
        <button onClick={onClose} disabled={busy}>All cartoons</button>
        <input
          className="title"
          aria-label="Cartoon name"
          defaultValue={project.name}
          maxLength={80}
          onBlur={(e) => {
            const name = e.target.value.trim();
            e.target.value = name || project.name;
            if (name) open.update((p) => (p.name === name ? p : { ...p, name }));
          }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        <span className="size">{format.width} × {format.height}</span>
        {open.persistent && <span className={save.kind === 'error' ? 'bad' : 'size'} role="status">{SAVE_LABEL[save.kind]}</span>}
        <button className="primary" onClick={runExport} disabled={busy || !stage}>
          {status.kind === 'exporting'
            ? `Exporting ${Math.round(status.fraction * 100)}%`
            : status.kind === 'checking'
              ? 'Checking…'
              : 'Export MP4'}
        </button>
      </header>
      {save.kind === 'error' && <p className="bad" role="alert">{save.message}</p>}
      {problem && <p className="bad" role="alert">{problem}</p>}
      <div className="stage" ref={holder} style={{ '--ratio': format.width / format.height } as CSSProperties} />
      <div className="controls">
        <button onClick={playing ? pause : play} disabled={busy || !stage}>{playing ? 'Pause' : 'Play'}</button>
        <input
          type="range"
          aria-label="Time"
          min={0}
          max={duration}
          step={1 / FPS}
          value={time}
          disabled={busy}
          onChange={(e) => {
            pause();
            setTime(Number(e.target.value));
          }}
        />
        <output>{time.toFixed(2)} / {duration.toFixed(2)} s</output>
      </div>
      <p className="size">Scene {layout.scenes.indexOf(scene) + 1} of {layout.scenes.length}: {scene.scene.title}</p>
      <section className="result" aria-live="polite">
        {status.kind === 'error' && <p className="bad">Export failed: {status.message}</p>}
        {status.kind === 'done' && (
          <>
            <p>
              Exported in {status.seconds.toFixed(1)} s, {(status.bytes / 1e6).toFixed(1)} MB.{' '}
              {status.path ? <>Saved to <code>{status.path}</code>. </> : 'Could not save to the exports folder. '}
              <a href={status.url} download={`${project.name}.mp4`}>Download a copy</a>
            </p>
            <ul>
              {status.checks.map((c) => (
                <li key={c.label}>
                  <b className={c.ok ? 'good' : 'bad'}>{c.ok ? 'Pass' : 'Fail'}</b> {c.label}: {c.detail}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
    </main>
  );
}
