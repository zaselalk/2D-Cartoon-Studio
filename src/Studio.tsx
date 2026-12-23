import { useCallback, useEffect, useRef, useState } from 'react';
import { saveExport } from './api';
import { checkExport, type CheckItem } from './checkExport';
import { addAsset, addClip, duplicateClip, findClip, removeClip } from './document/edit';
import { FPS, layoutProject, sceneAt } from './document/layout';
import type { Clip } from './document/schema';
import { newId } from './document/templates';
import { FileButton } from './editor/fields';
import { Inspector } from './editor/Inspector';
import { makeClip } from './editor/newClips';
import { Preview } from './editor/Preview';
import { SceneList } from './editor/SceneList';
import { type Selection, validSelection } from './editor/selection';
import { Timeline } from './editor/Timeline';
import { AUDIO_TYPES, importAudio } from './editor/uploads';
import { exportVideo } from './exportVideo';
import { Player, playingOf, timeOf, usePlayer } from './player';
import { formatOf } from './project';
import { type OpenProject, type SaveState, useOpenProject } from './projectStore';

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

const SHORTCUTS: [string, string][] = [
  ['Space', 'Play or pause'],
  ['← →', 'One frame back or forward'],
  ['Shift + ← →', 'One second back or forward'],
  ['Home, End', 'Start or end of the cartoon'],
  ['Ctrl + Z', 'Undo'],
  ['Ctrl + Shift + Z, Ctrl + Y', 'Redo'],
  ['Ctrl + D', 'Duplicate the selected clip'],
  ['Delete', 'Delete the selected clip'],
  ['Ctrl + wheel', 'Zoom the timeline'],
  ['Alt while dragging', 'Move freely, without snapping'],
];

/** Where in a scene to put the playhead so that the scene can be seen: a fade starts out black. */
const FADE_IN = 0.4;

const currentScene = (open: OpenProject, player: Player) => sceneAt(layoutProject(open.getState().project), player.getTime());

export function Studio({ open, onClose }: { open: OpenProject; onClose: () => void }) {
  const { project, save, canUndo, canRedo } = useOpenProject(open);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  /** From the last thing the user tried, and from drawing the picture. */
  const [failure, setFailure] = useState('');
  const [previewProblem, setPreviewProblem] = useState('');
  const [safeArea, setSafeArea] = useState(false);
  const onError = useCallback((error: unknown) => setFailure(message(error)), []);
  const [player] = useState(() => new Player(project, onError));
  const [wanted, setWanted] = useState<Selection>(() => ({ kind: 'scene', sceneId: project.scenes[0].id }));
  const wantedRef = useRef(wanted);
  const sceneId = usePlayer(player, () => currentScene(open, player).scene.id);
  const selection = validSelection(project, wanted, sceneId);

  const setSelection = useCallback((next: Selection) => {
    wantedRef.current = next;
    setWanted(next);
  }, []);

  /** Selects something and makes sure the preview shows the scene it is in. */
  const select = useCallback((next: Selection) => {
    setSelection(next);
    if (!('sceneId' in next)) return;
    const placed = layoutProject(open.getState().project).scenes.find((s) => s.scene.id === next.sceneId);
    if (!placed) return;
    const visibleFrom = placed.start + (placed.scene.transition === 'fade' ? Math.min(FADE_IN, placed.duration / 2) : 0);
    const inScene = currentScene(open, player).scene.id === next.sceneId;
    if (!inScene || (next.kind === 'scene' && player.getTime() < visibleFrom)) player.seek(visibleFrom);
  }, [open, player, setSelection]);

  useEffect(() => {
    let editing = false;
    const stopFollowingEdits = open.subscribe(() => {
      editing = true;
      const { project: next } = open.getState();
      player.setProject(next);
      // Reordering or resizing scenes moves them under the playhead; stay with the one being worked on.
      const chosen = wantedRef.current;
      const placed = 'sceneId' in chosen && layoutProject(next).scenes.find((s) => s.scene.id === chosen.sceneId);
      if (placed && currentScene(open, player).scene.id !== placed.scene.id) {
        player.seek(Math.min(Math.max(player.getTime(), placed.start), placed.start + placed.duration - 1 / FPS));
      }
      editing = false;
    });
    // Scrubbing or playing into another scene brings up that scene's settings.
    const stopFollowingTime = player.subscribe(() => {
      if (editing) return;
      const { id } = currentScene(open, player).scene;
      const shown = validSelection(open.getState().project, wantedRef.current, id);
      if (shown.kind === 'scene' && shown.sceneId !== id) setSelection({ kind: 'scene', sceneId: id });
    });
    return () => {
      stopFollowingEdits();
      stopFollowingTime();
      player.dispose();
    };
  }, [open, player, setSelection]);

  // --- Clips ---

  const selectedClip = selection.kind === 'clip' ? findClip(project, selection.sceneId, selection.clipId) : undefined;

  /** The playhead as a time in its scene, early enough that a new clip can be seen. */
  const insertionPoint = () => {
    const placed = currentScene(open, player);
    const last = placed.scene.duration === null ? placed.duration : Math.max(0, placed.duration - 1);
    return { scene: placed.scene, at: Math.min(player.getTime() - placed.start, last) };
  };
  const insert = (clip: Clip, targetScene: string) => {
    open.update((p) => addClip(p, targetScene, clip));
    select({ kind: 'clip', sceneId: targetScene, clipId: clip.id });
  };

  const { cast } = project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0];
  const chosenCharacter = selection.kind === 'character' ? selection.characterId
    : selectedClip && 'characterId' in selectedClip ? selectedClip.characterId : undefined;
  const actor = (cast.find((c) => c.characterId === chosenCharacter) ?? cast[0])?.characterId;
  const add = (type: 'dialogue' | 'action' | 'expression' | 'camera') => {
    const { scene, at } = insertionPoint();
    insert(makeClip(type, open.getState().project, scene, actor ?? '', at), scene.id);
  };
  const addSound = async (file: File) => {
    setFailure('');
    const { scene, at } = insertionPoint();
    try {
      const asset = await importAudio(project.id, file);
      const id = newId();
      open.update((p) => addClip(addAsset(p, asset), scene.id, {
        id, type: 'sound', assetId: asset.id, volume: 1, start: { at }, duration: Math.max(0.1, asset.duration),
      }));
      if (findClip(open.getState().project, scene.id, id)) select({ kind: 'clip', sceneId: scene.id, clipId: id });
    } catch (error) {
      onError(error);
    }
  };

  const deleteClip = () => {
    if (selection.kind !== 'clip') return;
    open.update((p) => removeClip(p, selection.sceneId, selection.clipId));
  };
  const copyClip = () => {
    if (selection.kind !== 'clip') return;
    const id = newId();
    open.update((p) => duplicateClip(p, selection.sceneId, selection.clipId, id));
    select({ kind: 'clip', sceneId: selection.sceneId, clipId: id });
  };

  // --- Keyboard ---

  const onKey = (e: KeyboardEvent) => {
    if (e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    const isBox = target.matches('textarea, select, input:not([type=range]):not([type=checkbox]):not([type=color])');
    const command = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (command) {
      // The boxes write straight to the project, so the project's own undo is the right one there too.
      if (target.classList.contains('title')) return;
      if (key === 'z' && !e.shiftKey) open.undo();
      else if (key === 'y' || key === 'z') open.redo();
      else if (key === 'd' && !isBox) copyClip();
      else return;
      return e.preventDefault();
    }
    if (isBox || e.altKey) return;
    if (key === ' ' && !target.matches('input, summary')) {
      if (!e.repeat) player.toggle();
    } else if (key === 'delete' || key === 'backspace') deleteClip();
    else if (target.matches('input')) return;
    else if (key === 'arrowleft') player.step(e.shiftKey ? -FPS : -1);
    else if (key === 'arrowright') player.step(e.shiftKey ? FPS : 1);
    else if (key === 'home') player.seek(0);
    else if (key === 'end') player.seek(Infinity);
    else return;
    e.preventDefault();
  };
  const onKeyRef = useRef(onKey);
  onKeyRef.current = onKey;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onKeyRef.current(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  // --- Export ---

  const closeResult = () => {
    if (status.kind === 'done') URL.revokeObjectURL(status.url);
    setStatus({ kind: 'idle' });
  };
  const runExport = async () => {
    player.pause();
    closeResult();
    setStatus({ kind: 'exporting', fraction: 0 });
    try {
      // `project` is a snapshot: editing can go on while it is exported and checked.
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
  const format = formatOf(project);
  return (
    <main className="editor">
      <header>
        <button onClick={onClose} disabled={busy}>All cartoons</button>
        <input
          key={project.name}
          type="text"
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
        <button onClick={() => open.undo()} disabled={!canUndo} title="Undo (Ctrl+Z)">Undo</button>
        <button onClick={() => open.redo()} disabled={!canRedo} title="Redo (Ctrl+Shift+Z)">Redo</button>
        <span className="size">{format.width} × {format.height}</span>
        {open.persistent && <span className={save.kind === 'error' ? 'bad' : 'size'} role="status">{SAVE_LABEL[save.kind]}</span>}
        <button className="primary" onClick={runExport} disabled={busy}>
          {status.kind === 'exporting'
            ? `Exporting ${Math.round(status.fraction * 100)}%`
            : status.kind === 'checking'
              ? 'Checking…'
              : 'Export MP4'}
        </button>
      </header>
      <div className="messages">
        {save.kind === 'error' && <p className="bad" role="alert">{save.message}</p>}
        {previewProblem && <p className="bad" role="alert">{previewProblem}</p>}
        {failure && <p className="bad" role="alert">{failure} <button className="link" onClick={() => setFailure('')}>Dismiss</button></p>}
        {(status.kind === 'done' || status.kind === 'error') && (
          <section className="result" aria-live="polite">
            <button className="link" onClick={closeResult}>Close</button>
            {status.kind === 'error' ? <p className="bad">Export failed: {status.message}</p> : (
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
        )}
      </div>
      <div className="workspace">
        <SceneList open={open} project={project} selection={selection} onSelect={select} />
        <Preview open={open} project={project} player={player} safeArea={safeArea && project.shape === 'vertical'} onSelect={select} onProblem={setPreviewProblem} />
        <Inspector
          open={open} project={project} selection={selection} onSelect={select} onError={onError}
          onDeleteClip={deleteClip} onDuplicateClip={copyClip}
        />
      </div>
      <div className="toolbar">
        <PlayButton player={player} />
        <Clock player={player} duration={layoutProject(project).duration} />
        <span className="group" role="group" aria-label="Add at the playhead">
          <span className="size">Add</span>
          <button onClick={() => add('dialogue')} disabled={!actor}>Line</button>
          <button onClick={() => add('action')} disabled={!actor}>Action</button>
          <button onClick={() => add('expression')} disabled={!actor}>Expression</button>
          <button onClick={() => add('camera')}>Camera</button>
          <FileButton accept={AUDIO_TYPES} onFile={addSound}>Sound</FileButton>
        </span>
        {project.shape === 'vertical' && (
          <label className="toggle" title="Roughly where the Shorts app covers the picture with its title and buttons">
            <input type="checkbox" checked={safeArea} onChange={(e) => setSafeArea(e.target.checked)} />Safe area
          </label>
        )}
        <details className="keys">
          <summary>Shortcuts</summary>
          <dl>{SHORTCUTS.map(([keys, what]) => <div key={keys}><dt>{keys}</dt><dd>{what}</dd></div>)}</dl>
        </details>
      </div>
      <Timeline open={open} project={project} player={player} selection={selection} onSelect={select} />
    </main>
  );
}

function PlayButton({ player }: { player: Player }) {
  const playing = usePlayer(player, playingOf);
  return <button className="play" onClick={() => player.toggle()} title="Space">{playing ? 'Pause' : 'Play'}</button>;
}

function Clock({ player, duration }: { player: Player; duration: number }) {
  const time = usePlayer(player, timeOf);
  return <output>{time.toFixed(2)} / {duration.toFixed(2)} s</output>;
}
