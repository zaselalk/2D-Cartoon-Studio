import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { OpenModels } from './ai/ChooseModel';
import { ModelsDialog } from './ai/Models';
import { languageName } from './ai/languages';
import { useAi } from './ai/store';
import { useTask } from './ai/tasks';
import { MAKE } from './ai/work';
import { saveExport } from './api';
import { checkExport, type CheckItem } from './checkExport';
import { addAsset, addClip, addElement, addToScene, duplicateClip, findClip, findScene, freeTime, removeClip, setPlace } from './document/edit';
import { showLanguage } from './document/takes';
import { FPS, layoutProject, layoutScene, sceneAt } from './document/layout';
import type { AiJob, Clip, ElementKind } from './document/schema';
import { Dialog } from './Dialog';
import { newId } from './document/templates';
import { FileButton } from './editor/fields';
import { Inspector } from './editor/Inspector';
import { silenceNote } from './editor/labels';
import { makeClip } from './editor/newClips';
import { Preview } from './editor/Preview';
import { SceneList } from './editor/SceneList';
import { type Selection, validSelection } from './editor/selection';
import { Timeline } from './editor/Timeline';
import { actorFor } from './editor/tracks';
import { AUDIO_TYPES, importAudio } from './editor/uploads';
import { findElement } from './elements';
import { exportVideo } from './exportVideo';
import { Icon } from './Icon';
import { Player, usePlayer } from './player';
import { formatOf, RESOLUTIONS, type Resolution } from './project';
import { type OpenProject, SAVE_LABEL, useOpenProject } from './projectStore';
import { VoicesAndArt } from './story/VoicesAndArt';

type Status =
  | { kind: 'idle' }
  | { kind: 'exporting'; fraction: number; stop: AbortController }
  | { kind: 'checking' }
  | { kind: 'done'; url: string; path: string | null; seconds: number; bytes: number; silence: string; checks: CheckItem[] }
  | { kind: 'error'; message: string };

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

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
  ['Esc', 'Leave a text box, so these keys work again'],
  ['Double-click a track', 'Add a clip there'],
];

const ADD_BUTTONS = [
  ['dialogue', 'Line'], ['action', 'Action'], ['expression', 'Expression'], ['show', 'Show'], ['move', 'Move'], ['camera', 'Camera'],
] as const;

/** Where in a scene to put the playhead so that the scene can be seen: a fade starts out black. */
const FADE_IN = 0.4;
/** Seconds after which something that comes into view can be seen. */
const ARRIVED = 0.4;

const currentScene = (open: OpenProject, player: Player) => sceneAt(layoutProject(open.getState().project), player.getTime());

export function Studio({ open, onClose, onStory }: {
  open: OpenProject; onClose: () => void; /** Goes back to the steps the cartoon was made with, if it has any. */ onStory?: () => void;
}) {
  const { project, save, canUndo, canRedo } = useOpenProject(open);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  /** From the last thing the user tried, and from drawing the picture. */
  const [failure, setFailure] = useState('');
  const [previewProblem, setPreviewProblem] = useState('');
  const [freshLine, setFreshLine] = useState<string | null>(null);
  const [showKeys, setShowKeys] = useState(false);
  /** Whether the models are open, and for which job if only one. */
  const [showModels, setShowModels] = useState<AiJob | boolean>(false);
  const [showVoices, setShowVoices] = useState(false);
  const { value: ai } = useAi();
  const making = useTask(open, MAKE);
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
    const { scenes } = layoutProject(open.getState().project);
    if (next.kind === 'element') {
      // A background can only be arranged where it is seen.
      const seenIn = scenes.find((s) => s.scene.placeId === next.elementId);
      if (seenIn && currentScene(open, player).scene.placeId !== next.elementId) player.seek(seenIn.start + Math.min(FADE_IN, seenIn.duration / 2));
      return;
    }
    if (!('sceneId' in next)) return;
    const placed = scenes.find((s) => s.scene.id === next.sceneId);
    if (!placed) return;
    const visibleFrom = placed.start + (placed.start > 0 && placed.scene.transition === 'fade' ? Math.min(FADE_IN, placed.duration / 2) : 0);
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

  /** The playhead as a time in its scene. */
  const here = () => {
    const placed = currentScene(open, player);
    return { targetScene: placed.scene.id, at: player.getTime() - placed.start };
  };
  /** Adds a clip at a time, or at the first moment after it when its track is free. */
  const insert = (type: Exclude<Clip['type'], 'sound'>, elementId: string | undefined, targetScene: string, at: number) => {
    const before = open.getState().project;
    const scene = findScene(before, targetScene);
    if (!scene) return;
    const free = freeTime(before, targetScene, { type, elementId: type === 'camera' ? undefined : elementId }, at);
    // In a scene of fixed length there may be no free time left that would be seen.
    const limit = scene.duration === null ? Infinity : Math.max(0, scene.duration - 0.5);
    const clip = makeClip(type, before, scene, elementId ?? '', free <= limit ? free : Math.min(at, limit));
    open.update((p) => addClip(type !== 'camera' && elementId ? addToScene(p, targetScene, elementId) : p, targetScene, clip));
    showClip(targetScene, clip.id);
    setFreshLine(type === 'dialogue' ? clip.id : null);
  };
  /** Selects a new clip and moves the playhead to it, so that what is added next lines up with it. */
  const showClip = (targetScene: string, clipId: string) => {
    select({ kind: 'clip', sceneId: targetScene, clipId });
    const { project: now } = open.getState();
    const placed = layoutProject(now).scenes.find((s) => s.scene.id === targetScene);
    const clip = placed && layoutScene(placed.scene, now.activeLanguage).clips.find((c) => c.clip.id === clipId);
    if (!clip) return;
    const time = player.getTime() - placed.start;
    const from = clip.start + (clip.clip.type === 'show' ? Math.min(ARRIVED, clip.duration / 2) : 0);
    if (time < from - 1e-6 || time >= clip.end) player.seek(placed.start + from);
  };

  const sceneHere = project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0];
  const chosen = selection.kind === 'element' ? selection.elementId
    : selectedClip && 'elementId' in selectedClip ? selectedClip.elementId : undefined;
  const actorOf = (type: Exclude<Clip['type'], 'sound'>) => (
    type === 'camera' ? findElement(project, chosen ?? sceneHere.placed[0]?.elementId) : actorFor(project, sceneHere, type, chosen));
  const add = (type: Exclude<Clip['type'], 'sound'>) => {
    const { targetScene, at } = here();
    insert(type, actorOf(type)?.id, targetScene, at);
  };
  /** Adds an element where the playhead is. Pictures and words are for a moment, so they get a clip to say when. */
  const addNew = (kind: ElementKind) => {
    const { targetScene, at } = here();
    const id = newId();
    open.update((p) => {
      const next = addElement(p, targetScene, kind, id);
      if (kind === 'place') return setPlace(next, targetScene, id);
      const scene = findScene(next, targetScene);
      if (!scene || (kind !== 'picture' && kind !== 'text')) return next;
      const from = scene.duration === null ? at : Math.min(at, Math.max(0, scene.duration - 1));
      return addClip(next, targetScene, { ...makeClip('show', next, scene, id, from), id: `${id}-shown` });
    });
    if (kind === 'picture' || kind === 'text') showClip(targetScene, `${id}-shown`);
    setSelection({ kind: 'element', elementId: id });
  };
  const addSound = async (file: File) => {
    setFailure('');
    const { targetScene, at } = here();
    try {
      const asset = await importAudio(project.id, file);
      const id = newId();
      open.update((p) => addClip(addAsset(p, asset), targetScene, {
        id, type: 'sound', assetId: asset.id, volume: 1, start: { at }, duration: Math.max(0.1, asset.duration),
      }));
      if (findClip(open.getState().project, targetScene, id)) showClip(targetScene, id);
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
    if (e.defaultPrevented || document.querySelector('dialog[open]')) return;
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
    if (isBox && key === 'escape') target.blur();
    if (isBox || e.altKey) return;
    if (key === ' ' && !target.matches('input')) {
      if (!e.repeat) player.toggle();
    } else if (key === 'delete' || key === 'backspace') deleteClip();
    else if (target.matches('input')) return;
    else if (key === 'arrowleft') player.step(e.shiftKey ? -FPS : -1);
    else if (key === 'arrowright') player.step(e.shiftKey ? FPS : 1);
    else if (key === 'home') player.seek(0);
    else if (key === 'end') player.seek(Infinity);
    else if (key === '?') setShowKeys(true);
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
    const stop = new AbortController();
    setStatus({ kind: 'exporting', fraction: 0, stop });
    try {
      // `project` is a snapshot: editing can go on while it is exported and checked.
      const { blob, seconds } = await exportVideo(project, (fraction) => setStatus({ kind: 'exporting', fraction, stop }), stop.signal);
      setStatus({ kind: 'checking' });
      const [path, checks] = await Promise.all([
        saveExport(blob, project.name).then((r) => r.path, () => null),
        checkExport(blob, project),
      ]);
      setStatus({ kind: 'done', url: URL.createObjectURL(blob), path, seconds, bytes: blob.size, silence: silenceNote(project), checks });
    } catch (error) {
      setStatus(stop.signal.aborted ? { kind: 'idle' } : { kind: 'error', message: message(error) });
    }
  };

  const busy = status.kind === 'exporting' || status.kind === 'checking';
  const [timelineHeight, setTimelineHeight] = useState(readTimelineHeight);
  const resizeTimeline = (height: number) => {
    const next = Math.round(Math.min(innerHeight * 0.65, Math.max(130, height)));
    setTimelineHeight(next);
    localStorage.setItem(TIMELINE_KEY, String(next));
  };
  const [sideWidth, setSideWidth] = useState(readSideWidth);
  const resizeSide = (width: number) => {
    const next = fitSide(width);
    setSideWidth(next);
    localStorage.setItem(SIDE_KEY, String(next));
  };

  return (
    <OpenModels value={(job) => setShowModels(job ?? true)}>
    <main className={`editor ${project.shape}`} style={{ '--timeline': `${timelineHeight}px`, '--side': `${sideWidth}px` } as CSSProperties}>
      <header className="top">
        <button className="quiet" onClick={onClose} disabled={busy} title="All cartoons" aria-label="All cartoons"><Icon name="back" /></button>
        <input
          key={project.name}
          type="text"
          className="title"
          aria-label="Cartoon name"
          title="Rename"
          defaultValue={project.name}
          maxLength={80}
          onBlur={(e) => {
            const name = e.target.value.trim();
            e.target.value = name || project.name;
            if (name) open.update((p) => (p.name === name ? p : { ...p, name }));
          }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
        {open.persistent && <span className={save.kind === 'error' ? 'bad' : 'size roomy'} role="status">{SAVE_LABEL[save.kind]}</span>}
        <button className="quiet" onClick={() => open.undo()} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
        <button className="quiet" onClick={() => open.redo()} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Icon name="redo" /></button>
        {onStory && <button className="quiet" onClick={onStory} disabled={busy} title="Back to the idea, script and storyboard">Story</button>}
        <button onClick={() => setShowVoices(true)} title="Make voices, translations and backgrounds">
          <Icon name="ai" />{making?.running ? `Making ${making.done} of ${making.total}` : <>Voices<span className="roomy"> and art</span></>}
        </button>
        {project.languages.length > 1 && (
          <select
            aria-label="Language" title="Language you see, hear and export" value={project.activeLanguage}
            onChange={(e) => { const language = e.target.value; open.update((p) => showLanguage(p, language)); }}
          >
            {project.languages.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
          </select>
        )}
        <button className="quiet" onClick={() => setShowModels(true)} aria-label="Models for this cartoon" title="Models for this cartoon"><Icon name="ai" /><span className="roomy">Models</span></button>
        <button className="quiet roomy" onClick={() => setShowKeys(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Icon name="keyboard" /></button>
        <select
          aria-label="Resolution" title="Resolution of the exported video" value={project.resolution}
          onChange={(e) => {
            const resolution = Number(e.target.value) as Resolution;
            open.update((p) => ({ ...p, resolution }));
          }}
        >
          {Object.keys(RESOLUTIONS).map((r) => {
            const { width, height } = formatOf({ shape: project.shape, resolution: Number(r) as Resolution });
            return <option key={r} value={r}>{width} × {height}</option>;
          })}
        </select>
        {status.kind === 'exporting' && <button className="quiet" onClick={() => status.stop.abort()}>Cancel</button>}
        <button
          className="primary export" onClick={runExport} disabled={busy}
          style={{ '--done': status.kind === 'exporting' ? status.fraction : status.kind === 'checking' ? 1 : 0 } as CSSProperties}
        >
          {status.kind === 'exporting' ? `Exporting ${Math.round(status.fraction * 100)}%` : status.kind === 'checking' ? 'Checking…' : 'Export video'}
        </button>
      </header>

      <SceneList open={open} project={project} selection={selection} onSelect={select} onAdd={addNew} />
      <Preview open={open} project={project} player={player} onSelect={select} onProblem={setPreviewProblem}
        arrangedPlace={selection.kind === 'element' && selection.elementId === sceneHere.placeId ? sceneHere.placeId : undefined}
        onVoices={() => setShowVoices(true)} />
      <Inspector
        open={open} project={project} player={player} selection={selection} sceneId={sceneHere.id} onSelect={select} onError={onError}
        freshLine={freshLine} onDeleteClip={deleteClip} onDuplicateClip={copyClip}
      />
      <Splitter edge="left" label="Settings width" size={() => fitSide(sideWidth)} onResize={resizeSide} />
      <Splitter edge="top" label="Timeline height" size={() => timelineHeight} onResize={resizeTimeline} />
      <Timeline
        open={open} project={project} player={player} selection={selection} onSelect={select} onAdd={insert}
        tools={(
          <span className="tools" role="group" aria-label="Add at the playhead">
            {ADD_BUTTONS.map(([type, label]) => {
              const actor = actorOf(type);
              // Nothing to show or move yet, so nothing to offer.
              if (!actor && (type === 'show' || type === 'move')) return null;
              return (
                <button
                  key={type} className={type} onClick={() => add(type)} disabled={type !== 'camera' && !actor}
                  title={type === 'camera' ? 'Add a camera shot at the playhead' : `Add for ${actor?.name || 'a character'} at the playhead`}
                >
                  <Icon name={type} />{label}
                </button>
              );
            })}
            <FileButton accept={AUDIO_TYPES} onFile={addSound} className="sound"><Icon name="sound" />Sound</FileButton>
          </span>
        )}
      />

      <div className="toasts">
        {save.kind === 'error' && <p className="bad" role="alert">{save.message}</p>}
        {previewProblem && <p className="bad" role="alert">{previewProblem}</p>}
        {failure && (
          <p className="bad" role="alert">
            {failure}<button className="quiet" onClick={() => setFailure('')} aria-label="Dismiss"><Icon name="close" /></button>
          </p>
        )}
        {status.kind === 'error' && (
          <p className="bad" role="alert">
            Export failed: {status.message}<button className="quiet" onClick={closeResult} aria-label="Dismiss"><Icon name="close" /></button>
          </p>
        )}
      </div>
      {showKeys && (
        <Dialog title="Keyboard shortcuts" onClose={() => setShowKeys(false)}>
          <dl className="keys">{SHORTCUTS.map(([keys, what]) => <div key={keys}><dt>{keys}</dt><dd>{what}</dd></div>)}</dl>
        </Dialog>
      )}
      {showModels && <ModelsDialog open={open} project={project} job={showModels === true ? undefined : showModels} onClose={() => setShowModels(false)} />}
      {showVoices && ai && (
        <Dialog title="Voices and art" onClose={() => setShowVoices(false)} wide><VoicesAndArt open={open} project={project} ai={ai} /></Dialog>
      )}
      {status.kind === 'done' && <ExportResult result={status} name={project.name} onClose={closeResult} />}
    </main>
    </OpenModels>
  );
}

const TIMELINE_KEY = 'studio-timeline-height';
const readTimelineHeight = () => Number(localStorage.getItem(TIMELINE_KEY)) || Math.min(372, innerHeight * 0.48);

const SIDE_KEY = 'studio-settings-width';
/** Leaves room for the scenes and the picture. The style sheet has the same upper limit, for when the window shrinks. */
const fitSide = (width: number) => Math.round(Math.min(innerWidth * 0.4, Math.max(200, width)));
const readSideWidth = () => Number(localStorage.getItem(SIDE_KEY)) || (innerWidth > 860 ? 272 : 218);

/** The edge above or to the left of a panel. Drag it, or use the arrow keys, to resize that panel. */
function Splitter({ edge, label, size, onResize }: { edge: 'top' | 'left'; label: string; size: () => number; onResize: (size: number) => void }) {
  const [axis, grow, shrink] = edge === 'top' ? ['clientY', 'ArrowUp', 'ArrowDown'] as const : ['clientX', 'ArrowLeft', 'ArrowRight'] as const;
  return (
    <div
      className={`splitter ${edge}`} role="separator" aria-orientation={edge === 'top' ? 'horizontal' : 'vertical'} aria-label={label}
      aria-valuenow={size()} tabIndex={0}
      onPointerDown={(e) => {
        const element = e.currentTarget;
        const from = e[axis];
        const before = size();
        element.setPointerCapture(e.pointerId);
        const move = (m: PointerEvent) => onResize(before + from - m[axis]);
        element.addEventListener('pointermove', move);
        element.addEventListener('lostpointercapture', () => element.removeEventListener('pointermove', move), { once: true });
      }}
      onKeyDown={(e) => {
        if (e.key !== grow && e.key !== shrink) return;
        e.preventDefault();
        onResize(size() + (e.key === grow ? 20 : -20));
      }}
    />
  );
}

function ExportResult({ result, name, onClose }: { result: Extract<Status, { kind: 'done' }>; name: string; onClose: () => void }) {
  const passed = result.checks.every((c) => c.ok);
  return (
    <Dialog title={passed ? 'Your video is ready' : 'Exported, but something is off'} onClose={onClose}>
      <video src={result.url} controls />
      <p>{result.path ? <>Saved to <code>{result.path}</code></> : 'It could not be saved to the exports folder, so download a copy.'}</p>
      {result.silence && <p className="note">{result.silence}</p>}
      <div className="buttons">
        <a className="button primary" href={result.url} download={`${name}.mp4`}>Download a copy</a>
        <button onClick={onClose}>Keep editing</button>
      </div>
      <details open={!passed}>
        <summary>{passed ? 'All checks passed' : 'Some checks failed'}, {(result.bytes / 1e6).toFixed(1)} MB in {result.seconds.toFixed(1)} s</summary>
        <ul>
          {result.checks.map((c) => (
            <li key={c.label}><b className={c.ok ? 'good' : 'bad'}>{c.ok ? 'Pass' : 'Fail'}</b> {c.label}: {c.detail}</li>
          ))}
        </ul>
      </details>
    </Dialog>
  );
}
