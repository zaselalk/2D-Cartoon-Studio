import { Fragment, memo, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { QueueBar } from '../ai/Making';
import { moveClip, trimClip } from '../document/edit';
import { FPS, layoutProject, type PlacedScene } from '../document/layout';
import type { Clip, Project } from '../document/schema';
import { editMouth, moveMouth } from '../document/takes';
import { newId } from '../document/templates';
import { Icon } from '../Icon';
import { type Player, timeOf, usePlayer } from '../player';
import type { OpenProject } from '../projectStore';
import { CAPTION_LABELS, clipLabel, MOUTH_LABELS } from './labels';
import { type Item, type Row, rowsOf } from './rows';
import { pieceSelected, type Selection } from './selection';
import { Unvoiced } from './Unvoiced';

const LANE = 26;
/** Width of the track names, as in the stylesheet. */
const LABELS = 120;
const MIN_ZOOM = 6;
const MAX_ZOOM = 400;
/** A very short cartoon does not need stretching over the whole window. */
const MAX_FIT_ZOOM = 130;
const SNAP_PX = 8;

type AddableType = Exclude<Clip['type'], 'sound'>;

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
  /** The scene at the playhead. */
  sceneId: string;
  onSelect: (selection: Selection) => void;
  /** Adds a clip at a time in a scene. */
  onAdd: (type: AddableType, elementId: string | undefined, sceneId: string, at: number, pieceId?: string) => void;
  /** Shown at the left of the bar above the tracks. */
  tools: ReactNode;
}

export const Timeline = memo(function Timeline({ open, project, player, selection, sceneId, onSelect, onAdd, tools }: Props) {
  const layout = layoutProject(project);
  /** Elements whose empty rows are shown too. */
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const pieceId = pieceSelected(project, project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0], selection)?.id;
  const rows = useMemo(() => rowsOf(project, unfolded, pieceId), [project, unfolded, pieceId]);
  const fold = (id: string) => setUnfolded((now) => { const next = new Set(now); if (!next.delete(id)) next.add(id); return next; });
  const scroller = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(0);
  /** After a zoom, the time that should stay under a given pixel. */
  const keep = useRef<{ time: number; px: number } | null>(null);

  const fitZoom = () => {
    const width = (scroller.current?.clientWidth ?? 800) - LABELS - 24;
    return Math.min(MAX_FIT_ZOOM, Math.max(MIN_ZOOM, width / layoutProject(open.getState().project).duration));
  };
  /** Until someone zooms, the whole cartoon stays in view as it grows. */
  const fitted = useRef(true);
  const dragging = useRef(false);
  const refit = () => { if (fitted.current && !dragging.current) setZoom(fitZoom()); };
  const refitRef = useRef(refit);
  refitRef.current = refit;
  useLayoutEffect(() => refitRef.current(), [layout.duration]);
  useEffect(() => {
    const observer = new ResizeObserver(() => refitRef.current());
    observer.observe(scroller.current!);
    return () => observer.disconnect();
  }, []);

  const zoomBy = (factor: number, px?: number) => {
    const el = scroller.current;
    if (!el) return;
    const at = px ?? Math.max(0, player.getTime() * zoom - el.scrollLeft);
    fitted.current = false;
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
      zoomRef.current(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX - el.getBoundingClientRect().left - LABELS);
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
    const width = el.clientWidth - LABELS;
    if (x < el.scrollLeft || x > el.scrollLeft + width - 30) el.scrollLeft = x - 30;
  }), [player, zoom]);

  const chosen = selection.kind === 'element' ? selection.elementId : undefined;
  // Bring the rows of a newly selected element into view, up or down only.
  useEffect(() => {
    const el = scroller.current;
    const rows = el?.querySelectorAll<HTMLElement>('.content .row.chosen');
    if (!el || !rows?.length) return;
    const view = el.getBoundingClientRect();
    const top = rows[0].getBoundingClientRect().top - view.top - 24;
    const bottom = rows[rows.length - 1].getBoundingClientRect().bottom - view.top - el.clientHeight;
    if (top < 0 || bottom > 0) el.scrollTop += top < 0 ? top : Math.min(top, bottom);
  }, [chosen, pieceId]);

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
    dragging.current = true;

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
      dragging.current = false;
      refitRef.current();
      element.removeEventListener('pointermove', onMove);
      element.removeEventListener('pointerup', stop);
      element.removeEventListener('pointercancel', stop);
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('pointerup', stop);
    element.addEventListener('pointercancel', stop);
  };

  /** The selected line, when it has a mouth to correct: its shapes get a row of their own. */
  const spoken = selection.kind === 'clip'
    ? rows.find((r) => r.type === 'dialogue' && r.items.some((i) => i.placed.clip.id === selection.clipId && i.scene.scene.id === selection.sceneId)) : undefined;
  const spokenItem = spoken?.items.find((i) => i.placed.clip.id === (selection as { clipId: string }).clipId);
  const take = spokenItem?.placed.clip.type === 'dialogue' ? spokenItem.placed.clip.versions[project.activeLanguage]?.take : undefined;

  const grabMouth = (e: ReactPointerEvent<HTMLElement>, item: Item, index: number, start: number) => {
    if (e.button !== 0 || !take) return;
    const element = e.currentTarget;
    const base = item.scene.start + item.placed.start;
    player.seek(base + start + 0.001);
    if (index === 0 || !(e.target as HTMLElement).dataset.edge) return;
    const from = e.clientX;
    const before = open.getState().project;
    const key = `drag:${newId()}`;
    element.setPointerCapture(e.pointerId);
    const onMove = (move: PointerEvent) => {
      const delta = (move.clientX - from) / zoom;
      open.update(() => editMouth(before, item.scene.scene.id, item.placed.clip.id, moveMouth(index, start + delta)), key);
    };
    element.addEventListener('pointermove', onMove);
    element.addEventListener('lostpointercapture', () => element.removeEventListener('pointermove', onMove), { once: true });
  };

  const addHere = (e: ReactMouseEvent, { type, elementId, pieceId: piece }: Row) => {
    if (e.target !== e.currentTarget || type === 'sound') return;
    const time = Math.min(timeAt(e.clientX), layout.duration - 1 / FPS);
    const placed = layout.scenes.findLast((x) => x.start <= time) ?? layout.scenes[0];
    if (piece !== undefined && placed.scene.placeId !== elementId) return;
    onAdd(type, elementId, placed.scene.id, toFrame(Math.max(0, time - placed.start)), piece);
  };

  const step = [0.5, 1, 2, 5, 10, 30, 60].find((s) => s * zoom >= 48) ?? 60;
  const width = layout.duration * zoom;
  const rowClass = (row: Row) => `row${row.name === undefined ? '' : ' first'}${chosen !== undefined && row.elementId === chosen && row.pieceId === (selection.kind === 'element' ? selection.pieceId : undefined) ? ' chosen' : ''}`;
  const captioned = !!project.captions && project.captions !== 'off';
  const empty = project.scenes.every((x) => x.clips.length === 0);
  return (
    <section className="timeline panel" aria-label="Timeline">
      <div className="bar">
        {tools}
        <span className="zoom">
          <button className="quiet" onClick={() => zoomBy(1 / 1.5)} aria-label="Zoom out" title="Zoom out (Ctrl + wheel)"><Icon name="minus" /></button>
          <button className="quiet" onClick={() => { fitted.current = true; keep.current = { time: 0, px: 0 }; refit(); }} title="Show the whole cartoon">Fit</button>
          <button className="quiet" onClick={() => zoomBy(1.5)} aria-label="Zoom in" title="Zoom in (Ctrl + wheel)"><Icon name="plus" /></button>
        </span>
      </div>
      <QueueBar open={open} />
      <div className="tracks" ref={scroller}>
        <div className="labels">
          <div className="ruler" />
          <div className="scene-strip">Scenes</div>
          {rows.map((row) => (
            <Fragment key={row.key}>
            <div className={rowClass(row)} style={{ height: row.lanes * LANE }}>
              {!!row.spare && (
                <button
                  className="fold" aria-expanded={unfolded.has(row.elementId!)} onClick={() => fold(row.elementId!)}
                  aria-label={`Empty rows of ${row.name || 'this element'}`} title={unfolded.has(row.elementId!) ? 'Hide the empty rows' : `Show ${row.spare === 1 ? 'the empty row' : `${row.spare} empty rows`}`}
                >
                  <Icon name="next" />
                </button>
              )}
              {row.name !== undefined && row.elementId !== undefined && (
                <button className="quiet" title={`Settings of ${row.name || 'this element'}`} onClick={() => onSelect({ kind: 'element', elementId: row.elementId!, pieceId: row.pieceId })}>
                  {row.name || 'No name'}
                </button>
              )}
              <span>{row.label}</span>
            </div>
            {row === spoken && take && <div className="row" style={{ height: LANE }}><span>Mouth</span></div>}
            </Fragment>
          ))}
          <div className="row first" style={{ height: LANE }}><span>Captions</span></div>
          <div className="row" style={{ height: LANE }}><span>Music</span></div>
        </div>
        <div className="content" ref={content} style={{ width: width + 24 }}>
          <div className="ruler" onPointerDown={scrub} onPointerMove={(e) => { if (e.buttons & 1) scrub(e); }}>
            {Array.from({ length: Math.floor(layout.duration / step + 1e-6) + 1 }, (_, i) => (
              <span key={i} style={{ left: i * step * zoom }}>{+(i * step).toFixed(1)}s</span>
            ))}
            <Playhead player={player} zoom={zoom} className="playhead-top" />
          </div>
          <div className="scene-strip">
            {layout.scenes.map(({ scene, start, duration }) => (
              <button
                key={scene.id}
                className={selection.kind === 'scene' && selection.sceneId === scene.id ? 'selected' : scene.id === sceneId ? 'current' : ''}
                style={{ left: start * zoom, width: duration * zoom - 2 }}
                title={scene.title}
                onClick={() => onSelect({ kind: 'scene', sceneId: scene.id })}
              >
                {scene.title}
              </button>
            ))}
          </div>
          {rows.map((row) => (
            <Fragment key={row.key}>
            <div
              className={rowClass(row)}
              style={{ height: row.lanes * LANE }}
              title={row.type === 'sound' ? undefined : 'Double-click to add a clip here'}
              onDoubleClick={(e) => addHere(e, row)}
            >
              {row.always.map((s) => <span key={s.scene.id} className="always" style={{ left: s.start * zoom, width: s.duration * zoom - 2 }}>Whole scene</span>)}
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
                    {clip.start.line !== undefined && <Icon name="link" />}
                    {label}
                    {clip.type !== 'dialogue' && <i data-edge="end" />}
                  </button>
                );
              })}
              {row.type === 'dialogue' && <Unvoiced open={open} project={project} items={row.items} zoom={zoom} laneHeight={LANE} />}
            </div>
            {row === spoken && spokenItem && take && (
              <div className="row mouth-row" style={{ height: LANE }}>
                {take.mouth.map(({ t, shape }, i) => (
                  <button
                    key={i} className="mouth" data-shape={shape} title={MOUTH_LABELS[shape]} aria-label={`${MOUTH_LABELS[shape]}, at ${t.toFixed(2)} seconds`}
                    style={{ left: (spokenItem.scene.start + spokenItem.placed.start + t) * zoom, width: Math.max(1, ((take.mouth[i + 1]?.t ?? take.duration) - t) * zoom - 1) }}
                    onPointerDown={(e) => grabMouth(e, spokenItem, i, t)}
                    onClick={(e) => { if (e.detail === 0) player.seek(spokenItem.scene.start + spokenItem.placed.start + t + 0.001); }}
                  >
                    {i > 0 && <i data-edge="start" />}{shape}
                  </button>
                ))}
              </div>
            )}
            </Fragment>
          ))}
          <div className="row first" style={{ height: LANE }}>
            <button
              className={`clip captions${captioned ? '' : ' empty'}${selection.kind === 'captions' ? ' selected' : ''}`}
              style={{ left: 0, top: 2, width: Math.max(8, width - 1) }}
              onClick={() => onSelect({ kind: 'captions' })}
            >
              {captioned ? `Captions: ${CAPTION_LABELS[project.captions!].toLowerCase()}` : 'Add captions'}
            </button>
          </div>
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
          <Playhead player={player} zoom={zoom} className="playhead" />
          {empty && <p className="hint">Nothing happens yet. Add a line above, or double-click any track.</p>}
        </div>
      </div>
    </section>
  );
});

function Playhead({ player, zoom, className }: { player: Player; zoom: number; className: string }) {
  const time = usePlayer(player, timeOf);
  return <div className={className} style={{ transform: `translateX(${time * zoom}px)` }} />;
}
