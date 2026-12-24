import { findClip, findScene } from '../document/edit';
import { findElement } from '../elements';
import type { Project } from '../document/schema';

export type Selection =
  | { kind: 'scene'; sceneId: string }
  | { kind: 'clip'; sceneId: string; clipId: string }
  | { kind: 'element'; elementId: string; /** The chosen piece of a place. */ pieceId?: string }
  | { kind: 'music' };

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
