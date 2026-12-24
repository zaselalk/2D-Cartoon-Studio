import { type CSSProperties, memo, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { changePieceHere, movePiece, positionAt, setPosition } from '../document/edit';
import { layoutProject, sceneAt } from '../document/layout';
import type { Project } from '../document/schema';
import { newId } from '../document/templates';
import { LAYERS, type Pose } from '../elements/types';
import { type CameraPose, depthShift, GROUND, groundRise } from '../elements/world';
import { evaluate } from '../evaluate';
import { Icon } from '../Icon';
import { type Player, playingOf, timeOf, usePlayer } from '../player';
import { formatOf } from '../project';
import type { OpenProject } from '../projectStore';
import { Stage } from '../stage';
import { silenceNote } from './labels';
import type { Selection } from './selection';

interface Props {
  open: OpenProject;
  project: Project;
  player: Player;
  onSelect: (selection: Selection) => void;
  /** A place whose pieces are being arranged. */
  arrangedPlace?: string;
  /** An empty string clears the last problem. */
  onProblem: (message: string) => void;
  /** Opens the screen where missing voices are made. */
  onVoices?: () => void;
  /** Leaves out the remark about missing voices. */
  quiet?: boolean;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const Preview = memo(function Preview({ open, project, player, onSelect, arrangedPlace, onProblem, onVoices, quiet }: Props) {
  const { shape, resolution } = project;
  const format = useMemo(() => formatOf({ shape, resolution }), [shape, resolution]);
  const [safeArea, setSafeArea] = useState(false);
  const holder = useRef<HTMLDivElement>(null);
  const [stage, setStage] = useState<Stage | null>(null);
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
    return player.subscribe(() => stage.render(player.getTime(), heldCamera.current));
  }, [stage, player]);

  useEffect(() => {
    if (!stage) return;
    let cancelled = false;
    stage.setProject(project).then(
      () => {
        if (cancelled) return;
        onProblem('');
        stage.render(player.getTime(), heldCamera.current);
      },
      (error) => { if (!cancelled) onProblem(message(error)); },
    );
    return () => { cancelled = true; };
  }, [stage, project, player, onProblem]);

  /** What is under the pointer, front-most first. Pieces of a background only count while it is being arranged. */
  const hit = (e: ReactPointerEvent) => {
    const box = holder.current!.getBoundingClientRect();
    const perPixel = format.viewWidth / box.width;
    const view = { x: (e.clientX - box.left) * perPixel, y: (e.clientY - box.top) * perPixel };
    const { scene, camera, elements } = evaluate(open.getState().project, player.getTime());
    const x = camera.x + (view.x - format.viewWidth / 2) / camera.zoom;
    const y = camera.y + (view.y - format.viewHeight / 2) / camera.zoom;
    const arranging = arrangedPlace === scene.placeId;
    const contains = (pose: Pose): boolean => {
      if ('alpha' in pose && pose.alpha <= 0) return false;
      switch (pose.kind) {
        case 'character': {
          const feet = GROUND - pose.air;
          return Math.abs(x - pose.x) < 75 * pose.scale && y < feet + 10 && y > feet - 510 * pose.scale;
        }
        case 'thing': {
          return pose.piece === arranging && Math.abs(x - pose.x - depthShift(pose.depth, camera)) < pose.width / 2 && y < pose.y && y > pose.y - pose.height;
        }
        case 'picture': return true;
        case 'text': return !!stage?.wordsContain(pose.id, view.x, view.y);
      }
    };
    const layered = elements.toSorted((a, b) => LAYERS.indexOf(a.layer) - LAYERS.indexOf(b.layer));
    // While arranging, pieces can be reached even behind someone.
    const pose = (arranging ? layered.findLast((p) => p.kind === 'thing' && p.piece && contains(p)) : undefined) ?? layered.findLast(contains);
    return { pose, camera, scene, worldPerPixel: perPixel / camera.zoom };
  };

  const grab = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !stage) return;
    player.pause();
    const before = open.getState().project;
    const { scene, start } = sceneAt(layoutProject(before), player.getTime());
    const { pose, camera, worldPerPixel } = hit(e);
    if (!pose) return onSelect({ kind: 'scene', sceneId: scene.id });
    const piece = pose.kind === 'thing' && pose.piece ? pose.id : undefined;
    onSelect({ kind: 'element', elementId: piece === undefined ? pose.id : scene.placeId, pieceId: piece });
    if (pose.kind !== 'character' && pose.kind !== 'thing') return;

    const time = player.getTime() - start;
    const from = piece !== undefined && pose.kind === 'thing' ? { x: pose.x, y: GROUND - pose.y - groundRise(pose.depth) }
      : positionAt(before, scene.id, pose.id, time) ?? { x: pose.x, y: 0 };
    const movedHere = piece !== undefined && scene.pieces?.[piece]?.x !== undefined;
    const element = e.currentTarget;
    const { clientX, clientY } = e;
    const key = `drag:${newId()}`;
    element.setPointerCapture(e.pointerId);
    const onMove = (move: PointerEvent) => {
      const [dx, dy] = [move.clientX - clientX, move.clientY - clientY];
      if (!heldCamera.current && Math.hypot(dx, dy) < 4) return;
      heldCamera.current = camera;
      const x = Math.round(from.x + dx * worldPerPixel);
      const lifted = Math.round(from.y - dy * worldPerPixel);
      // Close to the ground means on the ground.
      const y = Math.abs(lifted) < 14 ? 0 : lifted;
      open.update(() => {
        if (pose.kind === 'character') return setPosition(before, scene.id, pose.id, time, { x });
        if (piece === undefined) return setPosition(before, scene.id, pose.id, time, { x, y });
        return movedHere ? changePieceHere(before, scene.id, piece, { x, y }) : movePiece(before, scene.placeId, piece, { x, y });
      }, key);
    };
    const stop = () => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', stop);
      element.removeEventListener('pointercancel', stop);
      if (!heldCamera.current) return;
      heldCamera.current = undefined;
      stage.render(player.getTime());
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', stop);
    element.addEventListener('pointercancel', stop);
  };
  const canDrag = (e: ReactPointerEvent) => {
    const kind = hit(e).pose?.kind;
    return kind === 'character' || kind === 'thing';
  };

  const silence = silenceNote(project);
  return (
    <section className="preview" aria-label="Preview">
      <div className="screen"><div
        className="stage"
        ref={holder}
        style={{ '--ratio': format.width / format.height } as CSSProperties}
        onPointerDown={grab}
        onPointerMove={(e) => {
          if (!e.buttons) e.currentTarget.style.cursor = !player.isPlaying() && canDrag(e) ? 'grab' : '';
        }}
      >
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
