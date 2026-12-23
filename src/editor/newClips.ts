import type { Clip, ClipOf, Project, Scene } from '../document/schema';
import { newId } from '../document/templates';

/** A sensible starting clip of each kind, at a time in the scene. */
export function makeClip(type: Exclude<Clip['type'], 'sound'>, project: Project, scene: Scene, characterId: string, at: number): Clip {
  const base = { id: newId(), start: { at: Math.round(at * 1000) / 1000 } };
  switch (type) {
    case 'dialogue': return { ...base, type, characterId, versions: { [project.activeLanguage]: { text: 'New line' } } };
    case 'action': return { ...base, type, characterId, action: 'wave', duration: 1.5 };
    case 'expression': return { ...base, type, characterId, expression: 'happy', duration: 2 };
    case 'camera': return {
      ...base, type, shot: 'medium', duration: 2, ease: 0.5,
      target: scene.cast.some((c) => c.characterId === characterId) ? characterId : undefined,
    };
  }
}

/** Gives a clip what its new action needs, such as somewhere to walk to. */
export function withAction(clip: ClipOf<'action'>, action: ClipOf<'action'>['action'], x: number): Partial<ClipOf<'action'>> {
  if (action === 'walkTo') return { action, toX: clip.toX ?? (x < 960 ? x + 240 : x - 240) };
  if (action === 'turn') return { action, facing: clip.facing ?? 'left' };
  return { action };
}
