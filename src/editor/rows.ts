/** The rows of the timeline and what is in them. */
import { layoutProject, type PlacedClip, type PlacedScene } from '../document/layout';
import type { Clip, Project } from '../document/schema';
import { isStaged, nameOf } from '../elements';
import { tracksOf } from './tracks';

export interface Item { placed: PlacedClip; scene: PlacedScene; lane: number }
interface Track { key: string; label: string; type: Clip['type']; elementId?: string; /** A piece of the place that `elementId` is. */ pieceId?: string }
export interface Row extends Track {
  items: Item[]; lanes: number; /** Scenes it is in view of from start to end. */ always: PlacedScene[];
  /** Shown beside the element's first row. */ name?: string;
  /** On the element's first row: how many of its rows have nothing in them and can be folded away. */ spare?: number;
}

function makeRow(track: Track, layout: PlacedScene[]): Row {
  const belongs = (clip: Clip) => clip.type === track.type && ('elementId' in clip ? clip.elementId : undefined) === track.elementId && (clip.type === 'move' ? clip.pieceId : undefined) === track.pieceId;
  const laneEnds: number[] = [];
  const items = layout.flatMap((scene) => scene.clips.filter((c) => belongs(c.clip)).map((placed): Item => {
    const start = scene.start + placed.start;
    // Clips that overlap sit on separate lanes so each can still be grabbed.
    let lane = laneEnds.findIndex((end) => end <= start + 2e-3);
    if (lane < 0) lane = laneEnds.length;
    laneEnds[lane] = Math.min(scene.start + scene.duration, start + placed.duration);
    return { placed, scene, lane };
  }));
  const always = track.type !== 'show' ? [] : layout.filter((s) => (
    s.scene.placed.some((c) => c.elementId === track.elementId) && !items.some((i) => i.scene === s)));
  return { ...track, items, lanes: Math.max(1, laneEnds.length), always };
}
const isUsed = (row: Row) => row.items.length > 0 || row.always.length > 0;

/** An element's empty rows are left out unless it is one of the `unfolded`, but it always keeps one. */
export function rowsOf(project: Project, unfolded: ReadonlySet<string> = new Set(), /** A piece of a background that is being worked on. */ pieceId?: string): Row[] {
  const { scenes } = layoutProject(project);
  const ofElements = project.elements
    // Things that only stand in a background have nothing to time.
    .filter((e) => e.kind === 'character' || !isStaged(e) || project.scenes.some((s) => s.placed.some((c) => c.elementId === e.id)))
    .flatMap((e) => {
      const all = tracksOf(e).map(({ type, label }) => makeRow({ key: `${e.id}-${type}`, label, type, elementId: e.id }, scenes));
      const used = all.filter(isUsed);
      const needed = used.length > 0 ? used : all.slice(0, 1);
      const spare = all.length - needed.length;
      return (unfolded.has(e.id) ? all : needed).map((row, i): Row => (i === 0 ? { ...row, name: e.name, spare } : row));
    });
  // Most pieces just stand there, so only those that move have a row.
  const ofPieces = project.elements.flatMap((e) => (e.kind === 'place' ? e.pieces : []).flatMap((piece): Row[] => {
    const row = makeRow({ key: `${e.id}-${piece.id}`, label: 'Moves', type: 'move', elementId: e.id, pieceId: piece.id }, scenes);
    return isUsed(row) || piece.id === pieceId ? [{ ...row, name: nameOf(project, piece.elementId) }] : [];
  }));
  const sounds = makeRow({ key: 'sound', label: 'Sounds', type: 'sound' }, scenes);
  return [makeRow({ key: 'camera', label: 'Camera', type: 'camera' }, scenes), ...ofElements, ...ofPieces, ...(isUsed(sounds) ? [sounds] : [])];
}
