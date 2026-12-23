import { type CSSProperties, memo, type PointerEvent as ReactPointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { placeCharacter, placeOf } from '../document/edit';
import { layoutProject, sceneAt } from '../document/layout';
import type { Project } from '../document/schema';
import { newId } from '../document/templates';
import { type CameraPose, evaluate, GROUND } from '../evaluate';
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
  /** An empty string clears the last problem. */
  onProblem: (message: string) => void;
  /** Opens the screen where missing voices are made. */
  onVoices?: () => void;
  /** Leaves out the remark about missing voices. */
  quiet?: boolean;
}

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

export const Preview = memo(function Preview({ open, project, player, onSelect, onProblem, onVoices, quiet }: Props) {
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

  /** The character under the pointer, front-most first. */
  const hit = (e: ReactPointerEvent) => {
    const box = holder.current!.getBoundingClientRect();
    const perPixel = format.viewWidth / box.width;
    const { camera, characters } = evaluate(open.getState().project, player.getTime());
    const x = camera.x + ((e.clientX - box.left) * perPixel - format.viewWidth / 2) / camera.zoom;
    const y = camera.y + ((e.clientY - box.top) * perPixel - format.viewHeight / 2) / camera.zoom;
    const character = characters.findLast((c) => {
      const feet = GROUND - c.air;
      return Math.abs(x - c.x) < 75 * c.scale && y < feet + 10 && y > feet - 510 * c.scale;
    });
    return { character, camera, worldPerPixel: perPixel / camera.zoom };
  };

  const grab = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 || !stage) return;
    player.pause();
    const before = open.getState().project;
    const { scene, start } = sceneAt(layoutProject(before), player.getTime());
    const { character, camera, worldPerPixel } = hit(e);
    if (!character) return onSelect({ kind: 'scene', sceneId: scene.id });
    onSelect({ kind: 'character', characterId: character.id });

    const time = player.getTime() - start;
    const place = placeOf(before, scene.id, character.id, time) ?? character.x;
    const element = e.currentTarget;
    const from = e.clientX;
    const key = `drag:${newId()}`;
    element.setPointerCapture(e.pointerId);
    const onMove = (move: PointerEvent) => {
      const delta = move.clientX - from;
      if (!heldCamera.current && Math.abs(delta) < 4) return;
      heldCamera.current = camera;
      open.update(() => placeCharacter(before, scene.id, character.id, time, place + delta * worldPerPixel), key);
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

  const silence = silenceNote(project);
  return (
    <section className="preview" aria-label="Preview">
      <div className="screen"><div
        className="stage"
        ref={holder}
        style={{ '--ratio': format.width / format.height } as CSSProperties}
        onPointerDown={grab}
        onPointerMove={(e) => {
          if (!e.buttons) e.currentTarget.style.cursor = !player.isPlaying() && hit(e).character ? 'grab' : '';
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
