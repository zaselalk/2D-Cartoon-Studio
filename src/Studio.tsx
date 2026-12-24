import { type CSSProperties, useCallback, useEffect, useRef, useState } from 'react';
import { OpenModels } from './ai/ChooseModel';
import { ModelsDialog } from './ai/Models';
import { languageName } from './ai/languages';
import { useAi } from './ai/store';
import { useMissing } from './ai/Making';
import { useQueue } from './ai/queue';
import { saveExport } from './api';
import { checkExport, type CheckItem } from './checkExport';
import { addAsset, addClip, duplicateClip, findClip, removeClip } from './document/edit';
import { showLanguage } from './document/takes';
import { FPS, layoutProject, sceneAt } from './document/layout';
import type { AiJob } from './document/schema';
import { Dialog } from './Dialog';
import { newId } from './document/templates';
import { makeCommands, type Notice } from './editor/commands';
import { Inspector } from './editor/Inspector';
import { silenceNote } from './editor/labels';
import { Preview } from './editor/Preview';
import { ReadyDialog, useFindings } from './editor/Ready';
import { SceneList } from './editor/SceneList';
import { pieceSelected, type Selection, validSelection } from './editor/selection';
import { Timeline } from './editor/Timeline';
import { Tools } from './editor/Tools';
import { importAudio } from './editor/uploads';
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
  ['Delete', 'Delete the selected clip, or take the selected element out of the scene'],
  ['Ctrl + wheel', 'Zoom the timeline'],
  ['Alt while dragging', 'Move freely, without snapping'],
  ['Esc', 'Leave a text box, or let go of what is selected'],
  ['Right-click an element', 'See what you can do with it'],
  ['Double-click words in the picture', 'Change them there'],
  ['Double-click a track', 'Add a clip there'],
];

/** Where in a scene to put the playhead so that the scene can be seen: a fade starts out black. */
const FADE_IN = 0.4;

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
  /** What was just taken away. It is no longer offered back after any other change. */
  const [notice, setNotice] = useState<Notice | null>(null);
  /** The text whose words are being typed in the picture. */
  const [editing, setEditing] = useState<string | null>(null);
  const [showKeys, setShowKeys] = useState(false);
  /** Whether the models are open, and for which job if only one. */
  const [showModels, setShowModels] = useState<AiJob | boolean>(false);
  const [showVoices, setShowVoices] = useState(false);
  /** Whether the last look before exporting is open. */
  const [showReady, setShowReady] = useState(false);
  const { value: ai } = useAi();
  const findings = useFindings(project, ai, showReady);
  const making = useQueue(open).jobs.some((j) => j.state === 'making');
  const missing = useMissing(open, project).length;
  const onError = useCallback((error: unknown) => setFailure(message(error)), []);
  const endEditing = useCallback(() => setEditing(null), []);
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
    // An element can be in many scenes or in none, so choosing one leaves the preview where it is.
    if (!('sceneId' in next)) return;
    const { scenes } = layoutProject(open.getState().project);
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

  const [commands] = useState(() => makeCommands({
    open, player, select, setSelection, onError, onFreshLine: setFreshLine, onNotice: setNotice, onEditWords: setEditing,
  }));

  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(null), 9000);
    return () => clearTimeout(timer);
  }, [notice]);
  const undoNotice = () => {
    if (!notice) return;
    open.undo();
    setNotice(null);
    select(notice.selection);
  };

  const sceneHere = project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0];
  const chosen = selection.kind === 'element' ? selection.elementId
    : selectedClip && 'elementId' in selectedClip ? selectedClip.elementId : undefined;
  const addSound = async (file: File) => {
    setFailure('');
    const { sceneId: targetScene, at } = commands.here();
    try {
      const asset = await importAudio(project.id, file);
      const id = newId();
      open.update((p) => addClip(addAsset(p, asset), targetScene, {
        id, type: 'sound', assetId: asset.id, volume: 1, start: { at }, duration: Math.max(0.1, asset.duration),
      }));
      if (findClip(open.getState().project, targetScene, id)) commands.showClip(targetScene, id);
    } catch (error) {
      onError(error);
    }
  };

  const deleteClip = () => {
    if (selection.kind !== 'clip') return;
    open.update((p) => removeClip(p, selection.sceneId, selection.clipId));
  };
  /** An element is only taken out of this scene: deleting it everywhere is asked for by name. */
  const deleteSelected = () => {
    if (selection.kind === 'clip') return deleteClip();
    if (selection.kind !== 'element') return;
    const { elementId, pieceId } = selection;
    const place = findElement(project, elementId);
    const piece = place?.kind === 'place' ? place.pieces.find((x) => x.id === pieceId) : undefined;
    if (piece) commands.removePiece(elementId, piece.id, findElement(project, piece.elementId)?.name ?? '');
    else if (sceneHere.placed.some((c) => c.elementId === elementId)) commands.removeHere(elementId);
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
    if (isBox && key === 'escape') return target.blur();
    if (isBox || e.altKey || document.querySelector(':popover-open')) return;
    // Buttons in the picture and in menus are pressed with the space bar, as anywhere else.
    if (key === ' ' && target.closest('.element-bar, .board, .menu, .toolbar, summary')) return;
    if (key === ' ' && !target.matches('input')) {
      if (!e.repeat) player.toggle();
    } else if (key === 'delete' || key === 'backspace') deleteSelected();
    else if (key === 'escape') setSelection({ kind: 'scene', sceneId });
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
    setShowReady(false);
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
        <span className="group">
          {onStory && <button className="quiet" onClick={onStory} disabled={busy} aria-label="Story" title="Back to the idea, script and storyboard"><Icon name="story" /><span className="roomy">Story</span></button>}
          <button className="quiet" onClick={() => setShowVoices(true)} aria-label={`Voices and art${missing ? `, ${missing} missing` : ''}`} title="Make voices, translations and backgrounds">
            {making ? <span className="spinner" /> : <Icon name="ai" />}<span className="roomy">Voices and art</span>{missing > 0 && <span className="lacking"><span className="roomy">· </span>{missing}<span className="roomy"> missing</span></span>}
          </button>
          <button className="quiet" onClick={() => setShowModels(true)} aria-label="Models" title="Which AI model does which job in this cartoon"><Icon name="models" /><span className="roomy">Models</span></button>
        </span>
        <button className="quiet roomy" onClick={() => setShowKeys(true)} aria-label="Keyboard shortcuts" title="Keyboard shortcuts (?)"><Icon name="keyboard" /></button>
        {project.languages.length > 1 && (
          <select
            aria-label="Language" title="Language you see, hear and export" value={project.activeLanguage}
            onChange={(e) => { const language = e.target.value; open.update((p) => showLanguage(p, language)); }}
          >
            {project.languages.map((l) => <option key={l} value={l}>{languageName(l)}</option>)}
          </select>
        )}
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
        {findings.length > 0 && !busy && (
          <button className="quiet to-check" onClick={() => setShowReady(true)} title={`${findings.length} ${findings.length === 1 ? 'thing' : 'things'} worth a look before you export`} aria-label={`${findings.length} to look at before exporting`}>{findings.length}</button>
        )}
        <button
          className="primary export" onClick={() => (findings.length > 0 ? setShowReady(true) : void runExport())} disabled={busy}
          style={{ '--done': status.kind === 'exporting' ? status.fraction : status.kind === 'checking' ? 1 : 0 } as CSSProperties}
        >
          {status.kind === 'exporting' ? `Exporting ${Math.round(status.fraction * 100)}%` : status.kind === 'checking' ? 'Checking…' : 'Export video'}
        </button>
      </header>

      <SceneList open={open} project={project} selection={selection} sceneId={sceneHere.id} commands={commands} />
      <Preview open={open} project={project} player={player} onSelect={select} onProblem={setPreviewProblem}
        selection={selection} commands={commands} editing={editing} onEditingEnd={endEditing}
        onVoices={() => setShowVoices(true)} />
      <Inspector
        open={open} project={project} player={player} selection={selection} sceneId={sceneHere.id} commands={commands} onSelect={select} onError={onError}
        freshLine={freshLine} onDeleteClip={deleteClip} onDuplicateClip={copyClip}
      />
      <Splitter edge="left" label="Settings width" size={() => fitSide(sideWidth)} onResize={resizeSide} />
      <Splitter edge="top" label="Timeline height" size={() => timelineHeight} onResize={resizeTimeline} />
      <Timeline
        open={open} project={project} player={player} selection={selection} sceneId={sceneHere.id} onSelect={select} onAdd={commands.insert}
        tools={<Tools project={project} scene={sceneHere} chosen={chosen} piece={pieceSelected(project, sceneHere, selection)} commands={commands} onSound={addSound} />}
      />

      <div className="toasts">
        {save.kind === 'error' && <p className="bad" role="alert">{save.message}</p>}
        {notice?.project === project && (
          <p role="status">
            {notice.text}<button className="link" onClick={undoNotice}>Undo</button>
            <button className="quiet" onClick={() => setNotice(null)} aria-label="Dismiss"><Icon name="close" /></button>
          </p>
        )}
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
      {showReady && !showVoices && (
        <ReadyDialog
          findings={findings} onClose={() => setShowReady(false)} onExport={runExport} onVoices={() => setShowVoices(true)}
          onFix={(fix) => open.update(fix.change)}
          onGo={({ time, sceneId: scene, clipId, elementId }) => {
            setShowReady(false);
            player.pause();
            player.seek(time);
            setSelection(clipId !== undefined ? { kind: 'clip', sceneId: scene, clipId } : elementId !== undefined ? { kind: 'element', elementId } : { kind: 'scene', sceneId: scene });
          }}
        />
      )}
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
