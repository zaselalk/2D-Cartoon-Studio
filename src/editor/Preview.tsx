import { type CSSProperties, memo, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { clampDepth, clampScale, findClip, pieceAt, positionAt, scaleAt, setPieceAt, setPosition, setScale } from '../document/edit';
import { layoutProject, sceneAt } from '../document/layout';
import type { Project } from '../document/schema';
import { newId } from '../document/templates';
import { findElement } from '../elements';
import { LAYERS, type Pose } from '../elements/types';
import { type CameraPose, depthShift, GROUND } from '../elements/world';
import { evaluate } from '../evaluate';
import { Icon } from '../Icon';
import { type Player, playingOf, timeOf, usePlayer } from '../player';
import { formatOf } from '../project';
import type { OpenProject } from '../projectStore';
import { Stage } from '../stage';
import type { Commands } from './commands';
import { allActions } from './elementActions';
import { silenceNote } from './labels';
import { Menu, type OpenMenu } from './Menu';
import { Drawn, Overlay, type Target } from './Overlay';
import type { Selection } from './selection';

interface Props {
  open: OpenProject;
  project: Project;
  player: Player;
  onSelect: (selection: Selection) => void;
  /** With these, what is selected is outlined and can be changed in the picture. */
  selection?: Selection;
  commands?: Commands;
  /** The text whose words are being typed in the picture. */
  editing?: string | null;
  onEditingEnd?: () => void;
  /** An empty string clears the last problem. */
  onProblem: (message: string) => void;
  /** Opens the screen where missing voices are made. */
  onVoices?: () => void;
  /** Leaves out the remark about missing voices. */
  quiet?: boolean;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** The element that is selected, or that the selected clip is about. */
function targetOf(project: Project, selection: Selection | undefined): Target | undefined {
  if (selection?.kind === 'element') return selection;
  const clip = selection?.kind === 'clip' ? findClip(project, selection.sceneId, selection.clipId) : undefined;
  return clip && 'elementId' in clip ? { elementId: clip.elementId, ...(clip.type === 'move' && clip.pieceId !== undefined ? { pieceId: clip.pieceId } : {}) } : undefined;
}

/** How far up someone is dragged, in the world, to go from depth 0 to depth 1. */
const DRAG_DEPTH = 320;
/** Up to here a drag goes to the side only, so that people do not drift away by accident. */
const LEVEL = 26;

export const Preview = memo(function Preview({ open, project, player, onSelect, selection, commands, editing = null, onEditingEnd, onProblem, onVoices, quiet }: Props) {
  const { shape, resolution } = project;
  const format = useMemo(() => formatOf({ shape, resolution }), [shape, resolution]);
  const [safeArea, setSafeArea] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
  const [drawn] = useState(() => new Drawn());
  const [hovered, setHovered] = useState<string>();
  const [dragging, setDragging] = useState(false);
  const [raising, setRaising] = useState(false);
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const sceneId = usePlayer(player, () => sceneAt(layoutProject(open.getState().project), player.getTime()).scene.id);
  const sceneHere = project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0];
  const target: Target | undefined = targetOf(project, selection);
  /** The view as it was when a drag began, so the picture does not slide under the pointer. */
  const heldCamera = useRef<CameraPose | undefined>(undefined);

  useEffect(() => {
    let cancelled = false;
    let created: Stage | null = null;
    Stage.create(format).then(
      (made) => {
        if (cancelled) return made.destroy();
        created = made;
        holder.current?.prepend(made.canvas);
        setStage(made);
      },
      (error) => { if (!cancelled) onProblem(`Could not start the preview: ${message(error)}`); },
    );
    return () => {
      cancelled = true;
      created?.canvas.remove();
      created?.destroy();
      setStage(null);
    };
  }, [format, onProblem]);

  useEffect(() => {
    if (!stage) return;
    return player.subscribe(() => {
      stage.render(player.getTime(), heldCamera.current);
      if (!player.isPlaying()) drawn.tell();
    });
  }, [stage, player, drawn]);

  useEffect(() => {
    if (!stage) return;
    let cancelled = false;
    stage.setProject(project).then(
      () => {
        if (cancelled) return;
        onProblem('');
        stage.render(player.getTime(), heldCamera.current);
        drawn.tell();
      },
      (error) => { if (!cancelled) onProblem(message(error)); },
    );
    return () => { cancelled = true; };
  }, [stage, project, player, onProblem, drawn]);

  // What was under the pointer may be gone or somewhere else after a change.
  useEffect(() => setHovered(undefined), [project]);

  /** What is under the pointer: what is selected, so that it can be moved from behind something else, or else whatever is in front. */
  const hit = (e: { clientX: number; clientY: number }) => {
    const box = holder.current!.getBoundingClientRect();
    const perPixel = format.viewWidth / box.width;
    const view = { x: (e.clientX - box.left) * perPixel, y: (e.clientY - box.top) * perPixel };
    const { scene, camera, elements } = evaluate(open.getState().project, player.getTime());
    const x = camera.x + (view.x - format.viewWidth / 2) / camera.zoom;
    const y = camera.y + (view.y - format.viewHeight / 2) / camera.zoom;
    const place = findElement(open.getState().project, scene.placeId);
    const chosen = target?.elementId === scene.placeId ? target.pieceId : undefined;
    // A locked piece lets clicks through, unless it was selected in the list.
    const isLocked = (id: string) => id !== chosen && place?.kind === 'place' && !!place.pieces.find((piece) => piece.id === id)?.locked;
    const contains = (pose: Pose): boolean => {
      if ('alpha' in pose && pose.alpha <= 0) return false;
      switch (pose.kind) {
        case 'character': {
          const feet = GROUND - (pose.base ?? 0) - pose.air;
          return Math.abs(x - pose.x - depthShift(pose.depth ?? 0, camera)) < 75 * pose.scale && y < feet + 10 && y > feet - 510 * pose.scale;
        }
        case 'thing': {
          return !(pose.piece && isLocked(pose.id)) && Math.abs(x - pose.x - depthShift(pose.depth, camera)) < pose.width / 2 && y < pose.y && y > pose.y - pose.height;
        }
        case 'picture': return true;
        case 'text': return !!stage?.wordsContain(pose.id, view.x, view.y);
      }
    };
    const layered = elements.toSorted((a, b) => LAYERS.indexOf(a.layer) - LAYERS.indexOf(b.layer));
    const front = layered.findLast(contains);
    const pose = (chosen === undefined ? undefined : layered.find((p) => p.id === chosen && contains(p))) ?? front;
    return { pose, front, camera, scene, worldPerPixel: perPixel / camera.zoom };
  };

  /** Follows the pointer until it is let go, with the view held still, as one undo step. */
  const drag = (e: ReactPointerEvent<HTMLElement>, camera: CameraPose, change: (move: PointerEvent, key: string) => void, onClick?: () => void) => {
    const element = e.currentTarget;
    const { clientX, clientY } = e;
    const key = `drag:${newId()}`;
    element.setPointerCapture(e.pointerId);
    const onMove = (move: PointerEvent) => {
      if (!heldCamera.current && Math.hypot(move.clientX - clientX, move.clientY - clientY) < 4) return;
      if (!heldCamera.current) setDragging(true);
      heldCamera.current = camera;
      change(move, key);
    };
    const stop = (end: PointerEvent) => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', stop);
      element.removeEventListener('pointercancel', stop);
      if (!heldCamera.current) {
        if (end.type === 'pointerup') onClick?.();
        return;
      }
      heldCamera.current = undefined;
      setDragging(false);
      stage?.render(player.getTime());
      drawn.tell();
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', stop);
    element.addEventListener('pointercancel', stop);
  };

  const resize = (e: ReactPointerEvent<HTMLElement>, foot: { x: number; y: number }) => {
    e.stopPropagation();
    if (e.button !== 0 || !target) return;
    const before = open.getState().project;
    const { scene, start } = sceneAt(layoutProject(before), player.getTime());
    const time = player.getTime() - start;
    const { elementId, pieceId } = target;
    const place = findElement(before, elementId);
    const piece = place?.kind === 'place' ? place.pieces.find((x) => x.id === pieceId) : undefined;
    const from = (piece && pieceAt(before, scene, piece, time).scale) ?? scaleAt(before, scene.id, elementId, time);
    const reach = (at: { clientX: number; clientY: number }) => Math.hypot(at.clientX - foot.x, at.clientY - foot.y);
    const first = Math.max(12, reach(e));
    drag(e, evaluate(before, player.getTime()).camera, (move, key) => {
      const scale = clampScale((from * reach(move)) / first);
      open.update(() => (piece ? setPieceAt(before, scene.id, piece.id, time, { scale }) : setScale(before, scene.id, elementId, time, scale)), key);
    });
  };

  const grab = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !stage) return;
    setHovered(undefined);
    player.pause();
    const before = open.getState().project;
    const { scene, start } = sceneAt(layoutProject(before), player.getTime());
    const { pose, front, camera, worldPerPixel } = hit(e);
    if (!pose) return onSelect({ kind: 'scene', sceneId: scene.id });
    const pieceOf = (at: Pose) => (at.kind === 'thing' && at.piece ? at.id : undefined);
    const selectPose = (at: Pose) => onSelect({ kind: 'element', elementId: pieceOf(at) === undefined ? at.id : scene.placeId, pieceId: pieceOf(at) });
    const piece = pieceOf(pose);
    selectPose(pose);
    // Dragging moves what is selected; a plain click still reaches what stands in front of it.
    const onClick = () => { if (front && front.id !== pose.id) selectPose(front); };
    if (pose.kind !== 'character' && pose.kind !== 'thing') return;
    // The first press only selects a piece, so that a background is not pulled apart by accident.
    if (piece !== undefined && target?.pieceId !== piece) return;
    const place = findElement(before, scene.placeId);
    const part = place?.kind === 'place' ? place.pieces.find((x) => x.id === piece) : undefined;
    if (part?.locked) return onClick();

    const time = player.getTime() - start;
    const from = part ? pieceAt(before, scene, part, time)
      : positionAt(before, scene.id, pose.id, time) ?? { x: pose.x, y: 0 };
    const { clientX, clientY } = e;
    drag(e, camera, (move, key) => {
      const [dx, dy] = [move.clientX - clientX, move.clientY - clientY];
      const x = Math.round(from.x + dx * worldPerPixel);
      const lifted = Math.round(from.y - dy * worldPerPixel);
      // Close to the ground means on the ground.
      const y = Math.abs(lifted) < 14 ? 0 : lifted;
      open.update(() => {
        if (piece !== undefined) return setPieceAt(before, scene.id, piece, time, { x, y });
        if (pose.kind === 'thing' || raising) return setPosition(before, scene.id, pose.id, time, { x, y });
        const up = -dy * worldPerPixel;
        if (Math.abs(up) <= LEVEL) return setPosition(before, scene.id, pose.id, time, { x });
        const depth = clampDepth(((from as { depth?: number }).depth ?? 0) + (up - Math.sign(up) * LEVEL) / DRAG_DEPTH);
        return setPosition(before, scene.id, pose.id, time, { x, depth: Math.abs(depth) < 0.05 ? 0 : depth });
      }, key);
    }, onClick);
  };

  /** Shows what a click would select. */
  const point = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.buttons) return;
    const pose = player.isPlaying() ? undefined : hit(e).pose;
    const waits = pose?.kind === 'thing' && pose.piece && target?.pieceId !== pose.id;
    e.currentTarget.style.cursor = waits ? 'pointer' : pose?.kind === 'character' || pose?.kind === 'thing' ? 'grab' : '';
    setHovered(e.pointerType === 'mouse' && pose?.kind !== 'picture' ? pose?.id : undefined);
  };

  const openMenu = (e: ReactMouseEvent) => {
    const { pose, scene } = hit(e);
    if (!pose || !commands) return;
    e.preventDefault();
    player.pause();
    const pieceId = pose.kind === 'thing' && pose.piece ? pose.id : undefined;
    const elementId = pieceId === undefined ? pose.id : scene.placeId;
    const element = findElement(project, elementId);
    if (!element) return;
    onSelect({ kind: 'element', elementId, pieceId });
    setMenu({ label: element.name || 'This element', actions: allActions({ open, project, scene, element, pieceId, commands }), x: e.clientX, y: e.clientY });
  };

  const silence = silenceNote(project);
  return (
    <section className="preview" aria-label="Preview">
      <div className="screen"><div
        className="stage"
        ref={holder}
        style={{ '--ratio': format.width / format.height } as CSSProperties}
        onPointerDown={grab}
        onPointerMove={point}
        onPointerLeave={() => setHovered(undefined)}
        onContextMenu={openMenu}
        onDoubleClick={(e) => {
          const { pose } = hit(e);
          if (pose?.kind === 'text') commands?.editWords(pose.id);
        }}
      >
        {commands && stage && holder.current && (
          <Overlay
            open={open} project={project} scene={sceneHere} player={player} stage={stage} drawn={drawn} format={format} holder={holder.current}
            target={target} hovered={hovered} dragging={dragging} raising={raising} onRaising={setRaising} editing={editing} onEditingEnd={() => onEditingEnd?.()} commands={commands} onMenu={setMenu} onResize={resize}
          />
        )}
        {safeArea && shape === 'vertical' && <div className="safe-area" />}
      </div></div>
      <div className="transport">
        <Clock player={player} />
        <button className="quiet" onClick={() => player.seek(0)} aria-label="Go to the start" title="Start (Home)"><Icon name="toStart" /></button>
        <PlayButton player={player} />
        <button className="quiet" onClick={() => player.seek(Infinity)} aria-label="Go to the end" title="End (End)"><Icon name="toEnd" /></button>
        <span>
          <output title="Length">{layoutProject(project).duration.toFixed(2)} s</output>
          {shape === 'vertical' && (
            <button
              className="quiet" aria-pressed={safeArea} aria-label="Safe area" onClick={() => setSafeArea(!safeArea)}
              title="Safe area: roughly where the Shorts app covers the picture with its title and buttons"
            >
              <Icon name="phone" />
            </button>
          )}
        </span>
      </div>
      {menu && <Menu menu={menu} onClose={() => setMenu(null)} />}
      {silence && !quiet && <p className="note silence">{silence}{onVoices && <> <button className="link" onClick={onVoices}>Make voices</button></>}</p>}
    </section>
  );
});

function PlayButton({ player }: { player: Player }) {
  const playing = usePlayer(player, playingOf);
  return (
    <button className="play" onClick={() => player.toggle()} aria-label={playing ? 'Pause' : 'Play'} title={`${playing ? 'Pause' : 'Play'} (Space)`}>
      <Icon name={playing ? 'pause' : 'play'} />
    </button>
  );
}

function Clock({ player }: { player: Player }) {
  const time = usePlayer(player, timeOf);
  return <output title="Time">{time.toFixed(2)} s</output>;
}
