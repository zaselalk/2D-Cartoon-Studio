/** What the preview shows over the picture about what is selected or under the pointer. None of it is ever part of the video. */
import { type CSSProperties, type PointerEvent as ReactPointerEvent, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { changePieceHere, setWords } from '../document/edit';
import type { Project, Scene } from '../document/schema';
import { findElement } from '../elements';
import type { Rect } from '../elements/world';
import { Icon } from '../Icon';
import { type Player, playingOf, usePlayer } from '../player';
import type { Format } from '../project';
import type { OpenProject } from '../projectStore';
import type { Stage } from '../stage';
import type { Commands } from './commands';
import { quickActions } from './elementActions';
import type { Action, OpenMenu } from './Menu';
import { ActionButtons } from './Panel';

/** What is outlined: an element, or one piece of a place. */
export interface Target { elementId: string; pieceId?: string }

/** Tells the outline to look again whenever a new picture was drawn. */
export class Drawn {
  private count = 0;
  private readonly listeners = new Set<() => void>();
  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  };
  getCount = () => this.count;
  tell(): void {
    this.count += 1;
    for (const listener of this.listeners) listener();
  }
}

const CORNERS = ['nw', 'ne', 'sw', 'se'] as const;
/** Sizes in pixels, as in the stylesheet. */
const BUTTON = 34;
const BAR = 42;
const TAG = 22;
const GAP = 8;

const across = (a: Rect, b: Rect): Rect | null => {
  const [x, y] = [Math.max(a.x, b.x), Math.max(a.y, b.y)];
  const [width, height] = [Math.min(a.x + a.width, b.x + b.width) - x, Math.min(a.y + a.height, b.y + b.height) - y];
  return width > 2 && height > 2 ? { x, y, width, height } : null;
};
const placeOf = ({ x, y, width, height }: Rect): CSSProperties => ({ left: x, top: y, width, height });

interface Props {
  open: OpenProject;
  project: Project;
  /** The scene at the playhead. */
  scene: Scene;
  player: Player;
  stage: Stage;
  drawn: Drawn;
  format: Format;
  /** The element the picture is drawn in. */
  holder: HTMLElement;
  target?: Target;
  hovered?: string;
  dragging: boolean;
  /** The words being typed in the picture. */
  editing: string | null;
  onEditingEnd: () => void;
  commands: Commands;
  onMenu: (menu: OpenMenu) => void;
  /** Starts resizing what is selected. `foot` is the middle of its lower edge, which stays put, in page pixels. */
  /** Whether dragging someone up lifts them off the ground, instead of sending them farther away. */
  raising: boolean;
  onRaising: (raising: boolean) => void;
  onResize: (e: ReactPointerEvent<HTMLElement>, foot: { x: number; y: number }) => void;
}

export function Overlay(props: Props) {
  const { project, scene, player, stage, drawn, format, holder, target, hovered, dragging, editing, commands } = props;
  const playing = usePlayer(player, playingOf);
  useSyncExternalStore(drawn.subscribe, drawn.getCount);
  const [size, setSize] = useState({ width: holder.clientWidth, height: holder.clientHeight });
  useEffect(() => {
    const observer = new ResizeObserver(() => setSize({ width: holder.clientWidth, height: holder.clientHeight }));
    observer.observe(holder);
    return () => observer.disconnect();
  }, [holder]);
  if (playing) return null;

  const scale = size.width / format.viewWidth;
  const frame: Rect = { x: 0, y: 0, ...size };
  const inPixels = (box: Rect | null) => box && { x: box.x * scale, y: box.y * scale, width: box.width * scale, height: box.height * scale };
  const element = findElement(project, target?.elementId);
  const aim = target && (target.pieceId ?? target.elementId);
  const wholeFrame = element?.kind === 'place' && !target?.pieceId;
  const box = !element ? null : wholeFrame ? (scene.placeId === element.id ? frame : null)
    // A thing that only stands in the background is outlined there.
    : inPixels(stage.boxOf((p) => p.id === aim) ?? stage.boxOf((p) => p.kind === 'thing' && p.elementId === aim));
  const seen = box && across(box, frame);
  const over = hovered !== undefined && hovered !== aim ? inPixels(stage.boxOf((p) => p.id === hovered)) : null;
  const hover = over && across(over, frame);
  const piece = element?.kind === 'place' ? element.pieces.find((x) => x.id === target?.pieceId) : undefined;
  const thing = piece ? findElement(project, piece.elementId) : element;
  const actions = element ? quickActions({ open: props.open, project, scene, element, pieceId: target?.pieceId, commands }) : [];
  if (element?.kind === 'character' && actions.length > 0) {
    const { raising } = props;
    actions.splice(-1, 0, { label: raising ? 'Dragging up lifts them. Change to farther away' : 'Dragging up sends them farther away. Change to lifting', icon: raising ? 'raise' : 'farther', on: raising, run: () => props.onRaising(!raising) });
  }
  const resizable = (piece ? !piece.locked : thing?.kind === 'thing') && actions.length > 0;
  const hidden = piece && scene.placeId === element?.id && scene.pieces?.[piece.id]?.hidden;
  const absent = element && !seen && scene.placed.some((c) => c.elementId === element.id) ? element.name || 'It' : null;

  return (
    <div className="overlay">
      {hover && !dragging && <div className="outline hover" style={placeOf(hover)} />}
      {box && seen && (
        <div className={`outline${wholeFrame || thing?.kind === 'picture' ? ' whole' : ''}`} style={placeOf(seen)}>
          {!editing && <span className={`tag${seen.y < TAG ? ' in' : ''}`}>{thing?.name || 'No name'}{piece?.locked && <Icon name="lock" />}</span>}
          {resizable && CORNERS.map((corner) => (
            <span
              key={corner} className={`handle ${corner}`} title="Drag to resize"
              onPointerDown={(e) => {
                const { left, top } = holder.getBoundingClientRect();
                props.onResize(e, { x: left + box.x + box.width / 2, y: top + box.y + box.height });
              }}
            />
          ))}
        </div>
      )}
      {box && seen && !dragging && !editing && actions.length > 0 && <Bar actions={actions} seen={seen} size={size} name={thing?.name ?? ''} onMenu={props.onMenu} />}
      {element?.kind === 'text' && editing === element.id && (
        <Words open={props.open} project={project} id={element.id} at={seen} size={size} onEnd={props.onEditingEnd} />
      )}
      {hidden && (
        <p className="absent">
          <span><b>{thing?.name || 'It'}</b> is hidden in this scene.</span>
          <button onPointerDown={(e) => e.stopPropagation()} onClick={() => props.open.update((p) => changePieceHere(p, scene.id, piece.id, { hidden: undefined }))}>Show it</button>
        </p>
      )}
      {absent && !dragging && editing !== element?.id && (
        <p className="absent">
          <span><b>{absent}</b> {box ? 'is outside the picture.' : 'is not in view now.'}</span>
          {!box && <button onPointerDown={(e) => e.stopPropagation()} onClick={() => commands.goTo(element!.id)}>Go to it</button>}
        </p>
      )}
    </div>
  );
}

function Bar({ actions, seen, size, name, onMenu }: { actions: Action[]; seen: Rect; size: { width: number; height: number }; name: string; onMenu: (menu: OpenMenu) => void }) {
  // A narrow picture has them in rows.
  const inRow = Math.max(1, Math.min(actions.length, Math.floor((size.width - 16) / BUTTON)));
  const width = inRow * BUTTON + 8;
  const height = BAR + (Math.ceil(actions.length / inRow) - 1) * BUTTON;
  const left = Math.max(4, Math.min(seen.x + seen.width / 2 - width / 2, size.width - width - 4));
  const above = seen.y - TAG - height - 2;
  const below = seen.y + seen.height + GAP;
  // Below it is mostly ground. Above it there may be faces, and over it only when it fills the picture from top to bottom.
  const top = below + height <= size.height - 4 ? below : above >= 4 ? above : size.height - height - GAP;
  return (
    <div className="element-bar" role="toolbar" aria-label={`Change ${name || 'this'}`} style={{ left, top, width, height }} onPointerDown={(e) => e.stopPropagation()} onPointerMove={(e) => e.stopPropagation()} onContextMenu={(e) => e.stopPropagation()} onDoubleClick={(e) => e.stopPropagation()}>
      <ActionButtons actions={actions} onMenu={onMenu} />
    </div>
  );
}

/** A box over the words, to type them where they are. */
function Words({ open, project, id, at, size, onEnd }: { open: OpenProject; project: Project; id: string; at: Rect | null; size: { width: number; height: number }; onEnd: () => void }) {
  const element = findElement(project, id);
  // Words that are all deleted are not in the picture any more, but the box has to stay where it was.
  const last = useRef(at);
  if (at) last.current = at;
  const language = project.activeLanguage;
  if (element?.kind !== 'text') return null;
  const box = last.current ?? { x: 0, y: size.height * 0.4, width: size.width, height: 60 };
  const width = Math.min(size.width - 16, Math.max(box.width + 24, 220));
  return (
    <textarea
      className="words" aria-label="Words" autoFocus maxLength={300} dir="auto" value={element.versions[language]?.text ?? ''}
      placeholder={Object.values(element.versions).find((v) => v.text)?.text ?? 'Type the words'}
      style={{ width, left: Math.max(8, Math.min(box.x + box.width / 2 - width / 2, size.width - width - 8)), top: Math.max(8, Math.min(box.y, size.height - 110)), minHeight: Math.min(box.height, 160) }}
      onFocus={(e) => e.currentTarget.select()}
      onPointerDown={(e) => e.stopPropagation()}
      onDoubleClick={(e) => e.stopPropagation()}
      onChange={(e) => { const words = e.target.value; open.update((p) => setWords(p, id, language, words), `${id}-words`); }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape' && !(e.key === 'Enter' && !e.shiftKey)) return;
        e.preventDefault();
        onEnd();
      }}
      onBlur={onEnd}
    />
  );
}
