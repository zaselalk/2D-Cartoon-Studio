import { findClip, findScene } from '../document/edit';
import { findElement } from '../elements';
import type { Piece, Project, Scene } from '../document/schema';

export type Selection =
  | { kind: 'scene'; sceneId: string }
  | { kind: 'clip'; sceneId: string; clipId: string }
  | { kind: 'element'; elementId: string; /** The chosen piece of a place. */ pieceId?: string }
  | { kind: 'music' }
  | { kind: 'captions' };

/** Selects an element as it is in a scene: a thing that is only there as part of the background is selected as that piece. */
export function selectIn(project: Project, scene: Scene, elementId: string): Selection {
  const place = findElement(project, scene.placeId);
  const piece = place?.kind === 'place' && !scene.placed.some((c) => c.elementId === elementId) ? place.pieces.find((x) => x.elementId === elementId) : undefined;
  return piece ? { kind: 'element', elementId: scene.placeId, pieceId: piece.id } : { kind: 'element', elementId };
}

/** The piece of a scene's background that is selected, or that the selected clip moves. */
export function pieceSelected(project: Project, scene: Scene, selection: Selection): Piece | undefined {
  const clip = selection.kind === 'clip' ? findClip(project, selection.sceneId, selection.clipId) : undefined;
  const id = selection.kind === 'element' ? selection.pieceId : clip?.type === 'move' ? clip.pieceId : undefined;
  const place = findElement(project, scene.placeId);
  return id !== undefined && place?.kind === 'place' ? place.pieces.find((x) => x.id === id) : undefined;
}

/** Undo or deleting can remove what was selected; fall back to a scene that exists. */
export function validSelection(project: Project, selection: Selection, currentSceneId: string): Selection {
  const exists = selection.kind === 'scene' ? findScene(project, selection.sceneId)
    : selection.kind === 'clip' ? findClip(project, selection.sceneId, selection.clipId)
      : selection.kind === 'element' ? findElement(project, selection.elementId)
        : true;
  if (exists) return selection;
  const sceneId = selection.kind === 'clip' && findScene(project, selection.sceneId) ? selection.sceneId : currentSceneId;
  return { kind: 'scene', sceneId };
}
