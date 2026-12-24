import { pieceAt, positionAt } from '../document/edit';
import type { Clip, ClipOf, Project, Scene } from '../document/schema';
import { findElement } from '../elements';
import { NEW_LINE, newId } from '../document/templates';

/** A sensible starting clip of each kind, at a time in the scene. */
export function makeClip(type: Exclude<Clip['type'], 'sound'>, project: Project, scene: Scene, elementId: string, at: number, pieceId?: string): Clip {
  const base = { id: newId(), start: { at: Math.round(at * 1000) / 1000 } };
  switch (type) {
    case 'dialogue': return { ...base, type, elementId, versions: { [project.activeLanguage]: { text: NEW_LINE } } };
    case 'action': return { ...base, type, elementId, action: 'wave', duration: 1.5 };
    case 'expression': return { ...base, type, elementId, expression: 'happy', duration: 2 };
    case 'camera': return {
      ...base, type, shot: 'medium', duration: 2, ease: 0,
      target: scene.placed.some((c) => c.elementId === elementId) && ['character', 'thing'].includes(findElement(project, elementId)?.kind ?? '')
        ? elementId : undefined,
    };
    case 'show': return { ...base, type, elementId, duration: 3, enter: findElement(project, elementId)?.kind === 'picture' ? 'fade' : 'pop', exit: 'fade' };
    case 'move': {
      const place = pieceId === undefined ? undefined : findElement(project, elementId);
      const piece = place?.kind === 'place' ? place.pieces.find((e) => e.id === pieceId) : undefined;
      const x = (piece ? pieceAt(project, scene, piece, at) : positionAt(project, scene.id, elementId, at))?.x ?? 960;
      return { ...base, type, elementId, ...(piece ? { pieceId } : {}), duration: 2, toX: x < 960 ? x + 300 : x - 300 };
    }
  }
}

/** Gives a clip what its new action needs, such as somewhere to walk to. */
export function withAction(clip: ClipOf<'action'>, action: ClipOf<'action'>['action'], x: number): Partial<ClipOf<'action'>> {
  if (action === 'walkTo') return { action, toX: clip.toX ?? (x < 960 ? x + 240 : x - 240) };
  if (action === 'turn') return { action, facing: clip.facing ?? 'left' };
  return { action };
}
