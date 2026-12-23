import { memo, type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { moveClip, trimClip } from '../document/edit';
import { FPS, layoutProject, type PlacedClip, type PlacedScene } from '../document/layout';
import type { Clip, Project } from '../document/schema';
import { newId } from '../document/templates';
import { type Player, timeOf, usePlayer } from '../player';
import type { OpenProject } from '../projectStore';
import { clipLabel } from './labels';
import type { Selection } from './selection';

const LANE = 26;
const MIN_ZOOM = 6;
const MAX_ZOOM = 400;
const SNAP_PX = 8;

interface Item { placed: PlacedClip; scene: PlacedScene; lane: number }
interface Row { key: string; label: string; group?: string; items: Item[]; lanes: number }

function makeRow(key: string, label: string, layout: PlacedScene[], belongs: (clip: Clip) => boolean, group?: string): Row {
  const laneEnds: number[] = [];
  const items = layout.flatMap((scene) => scene.clips.filter((c) => belongs(c.clip)).map((placed): Item => {
    const start = scene.start + placed.start;
    // Clips that overlap sit on separate lanes so each can still be grabbed.
    let lane = laneEnds.findIndex((end) => end <= start + 1e-6);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = Math.min(scene.start + scene.duration, start + placed.duration);
    return { placed, scene, lane };
  }));
  return { key, label, group, items, lanes: Math.max(1, laneEnds.length) };
}

function rowsOf(project: Project): Row[] {
  const { scenes } = layoutProject(project);
  return [
    makeRow('camera', 'Camera', scenes, (c) => c.type === 'camera'),
    ...project.characters.flatMap(({ id, name }) => {
      const mine = (type: Clip['type']) => (c: Clip) => c.type === type && 'characterId' in c && c.characterId === id;
      return [
        makeRow(`${id}-voice`, 'Voice', scenes, mine('dialogue'), name),
        makeRow(`${id}-action`, 'Action', scenes, mine('action')),
        makeRow(`${id}-face`, 'Face', scenes, mine('expression')),
      ];
    }),
    makeRow('sound', 'Sounds', scenes, (c) => c.type === 'sound'),
  ];
}

/** Times worth lining up with: the playhead, scene edges, and clips that will not move along. */
function snapTimes(scene: PlacedScene, clipId: string, playhead: number): number[] {
  const byId = new Map(scene.clips.map((c) => [c.clip.id, c.clip]));
  const movesAlong = (clip: Clip) => {
    let next: Clip | undefined = clip;
    for (let i = 0; next && i < scene.clips.length + 1; i += 1) {
      if (next.id === clipId) return true;
      next = next.start.line === undefined ? undefined : byId.get(next.start.line);
    }
    return false;
  };
  const others = scene.clips.filter((c) => !movesAlong(c.clip)).flatMap((c) => [c.start, c.end]);
  return [0, scene.duration, playhead - scene.start, ...others].filter((t) => t >= 0);
}

function snap(value: number, targets: number[], within: number): number | null {
  const nearest = targets.reduce((best, t) => (Math.abs(t - value) < Math.abs(best - value) ? t : best), Infinity);
  return Math.abs(nearest - value) <= within ? nearest : null;
}
const toFrame = (t: number) => Math.round(t * FPS) / FPS;

interface Props {
  open: OpenProject;
  project: Project;
  player: Player;
  selection: Selection;
  onSelect: (selection: Selection) => void;
}

export const Timeline = memo(function Timeline({ open, project, player, selection, onSelect }: Props) {
  const layout = layoutProject(project);
  const rows = useMemo(() => rowsOf(project), [project]);
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  /** After a zoom, the time that should stay under a given pixel. */
  const keep = useRef<{ time: number; px: number } | null>(null);

  const fitZoom = () => {
    const width = (scroller.current?.clientWidth ?? 800) - 96 - 24;
    return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, width / layoutProject(open.getState().project).duration));
  };
  useLayoutEffect(() => setZoom(fitZoom()), []);

  const zoomBy = (factor: number, px?: number) => {
    const el = scroller.current;
    if (!el) return;
    const at = px ?? Math.max(0, player.getTime() * zoom - el.scrollLeft);
    keep.current = { time: (el.scrollLeft + at) / zoom, px: at };
    setZoom(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoom * factor)));
  };
  useLayoutEffect(() => {
    if (!keep.current || !scroller.current) return;
    scroller.current.scrollLeft = keep.current.time * zoom - keep.current.px;
    keep.current = null;
  }, [zoom]);

  const zoomRef = useRef(zoomBy);
  zoomRef.current = zoomBy;
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      zoomRef.current(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - el.getBoundingClientRect().left - 96);
    };
    // React attaches wheel listeners as passive, which could not stop the page zooming.
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // Keep the playhead in view while playing.
  useEffect(() => player.subscribe(() => {
    const el = scroller.current;
    if (!el || !player.isPlaying()) return;
    const x = player.getTime() * zoom;
    const width = el.clientWidth - 96;
    if (x < el.scrollLeft || x > el.scrollLeft + width - 30) el.scrollLeft = x - 30;
  }), [player, zoom]);

  const timeAt = (clientX: number) => (clientX - content.current!.getBoundingClientRect().left) / zoom;

  const scrub = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    player.seek(toFrame(timeAt(e.clientX)));
  };

  const grab = (e: ReactPointerEvent<HTMLElement>, { placed, scene }: Item) => {
    if (e.button !== 0) return;
    const { clip } = placed;
    const sceneId = scene.scene.id;
    onSelect({ kind: 'clip', sceneId, clipId: clip.id });
    const handle = (e.target as HTMLElement).dataset.edge as 'start' | 'end' | undefined;
    const element = e.currentTarget;
    const before = open.getState().project;
    const targets = snapTimes(scene, clip.id, player.getTime());
    const from = e.clientX;
    const key = `drag:${newId()}`;
    let moved = false;
    element.setPointerCapture(e.pointerId);

    const onMove = (move: PointerEvent) => {
      if (!moved && Math.abs(move.clientX - from) < 4) return;
      moved = true;
      const delta = (move.clientX - from) / zoom;
      const within = move.altKey ? -1 : SNAP_PX / zoom;
      // Always worked out from the project as it was, so rounding cannot build up along the way.
      open.update(() => {
        if (handle) {
          const wanted = (handle === 'start' ? placed.start : placed.end) + delta;
          return trimClip(before, sceneId, clip.id, handle, snap(wanted, targets, within) ?? toFrame(wanted));
        }
        const wanted = placed.start + delta;
        const start = snap(wanted, targets, within);
        const end = snap(wanted + placed.duration, targets, within);
        const useEnd = end !== null && (start === null || Math.abs(end - placed.duration - wanted) < Math.abs(start - wanted));
        return moveClip(before, sceneId, clip.id, useEnd ? end - placed.duration : start ?? toFrame(wanted));
      }, key);
    };
    const stop = () => {
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', stop);
      element.removeEventListener('pointercancel', stop);
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', stop);
    element.addEventListener('pointercancel', stop);
  };

  const step = [0.5, 1, 2, 5, 10, 30, 60].find((s) => s * zoom >= 48) ?? 60;
  const width = layout.duration * zoom;
  return (
    <div className="timeline">
      <div className="zoom">
        <button onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out">−</button>
        <button onClick={() => { keep.current = { time: 0, px: 0 }; setZoom(fitZoom()); }}>Fit</button>
        <button onClick={() => zoomBy(1.5)} aria-label="Zoom in">+</button>
      </div>
      <div className="tracks" ref={scroller}>
        <div className="labels">
          <div className="ruler" />
          <div className="scene-strip">Scenes</div>
          {rows.map((row) => (
            <div key={row.key} className={row.group === undefined ? 'row' : 'row grouped'} style={{ height: row.lanes * LANE }}>
              <span>{row.label}</span>{row.group !== undefined && <b title={row.group}>{row.group}</b>}
            </div>
          ))}
          <div className="row" style={{ height: LANE }}><span>Music</span></div>
        </div>
        <div className="content" ref={content} style={{ width: width + 24 }}>
          <div className="ruler" onPointerDown={scrub} onPointerMove={(e) => { if (e.buttons & 1) scrub(e); }}>
            {Array.from({ length: Math.floor(layout.duration / step + 1e-6) + 1 }, (_, i) => (
              <span key={i} style={{ left: i * step * zoom }}>{+(i * step).toFixed(1)}s</span>
            ))}
          </div>
          <div className="scene-strip">
            {layout.scenes.map(({ scene, start, duration }) => (
              <button
                key={scene.id}
                className={selection.kind === 'scene' && selection.sceneId === scene.id ? 'selected' : ''}
                style={{ left: start * zoom, width: duration * zoom - 2 }}
                title={scene.title}
                onClick={() => onSelect({ kind: 'scene', sceneId: scene.id })}
              >
                {scene.title}
              </button>
            ))}
          </div>
          {rows.map((row) => (
            <div key={row.key} className={row.group === undefined ? 'row' : 'row grouped'} style={{ height: row.lanes * LANE }}>
              {row.items.map((item) => {
                const { placed: { clip, start, end }, scene, lane } = item;
                const visibleEnd = Math.min(end, scene.duration);
                const label = clipLabel(project, clip);
                const selected = selection.kind === 'clip' && selection.clipId === clip.id && selection.sceneId === scene.scene.id;
                return (
                  <button
                    key={`${scene.scene.id}/${clip.id}`}
                    className={`clip ${clip.type}${selected ? ' selected' : ''}${end > scene.duration + 1e-3 ? ' cut' : ''}`}
                    style={{ left: (scene.start + start) * zoom, top: lane * LANE + 2, width: Math.max(8, (visibleEnd - start) * zoom - 1) }}
                    title={label}
                    aria-pressed={selected}
                    onPointerDown={(e) => grab(e, item)}
                    onClick={() => onSelect({ kind: 'clip', sceneId: scene.scene.id, clipId: clip.id })}
                  >
                    {clip.type !== 'dialogue' && <i data-edge="start" />}
                    {label}
                    {clip.type !== 'dialogue' && <i data-edge="end" />}
                  </button>
                );
              })}
            </div>
          ))}
          <div className="row" style={{ height: LANE }}>
            <button
              className={`clip music${project.music ? '' : ' empty'}${selection.kind === 'music' ? ' selected' : ''}`}
              style={{ left: 0, top: 2, width: Math.max(8, width - 1) }}
              onClick={() => onSelect({ kind: 'music' })}
            >
              {project.music ? project.assets.find((a) => a.id === project.music?.assetId)?.name ?? 'Missing music' : 'Add music'}
            </button>
          </div>
          {layout.scenes.slice(1).map(({ scene, start }) => <div key={scene.id} className="boundary" style={{ left: start * zoom }} />)}
          <Playhead player={player} zoom={zoom} />
        </div>
      </div>
    </div>
  );
});

function Playhead({ player, zoom }: { player: Player; zoom: number }) {
  const time = usePlayer(player, timeOf);
  return <div className="playhead" style={{ transform: `translateX(${time * zoom}px)` }} />;
}
