/** Backgrounds: a base, and any number of things standing in it at different depths. */
import type { ElementOf, Project, Scene } from '../document/schema.ts';
import { thingAt, type ThingPose } from './thing.ts';
import type { Kind } from './types.ts';
import { groundRise } from './world.ts';

export const placeOf = (project: Project, scene: Scene): ElementOf<'place'> | undefined =>
  project.elements.find((e): e is ElementOf<'place'> => e.kind === 'place' && e.id === scene.placeId);

/** The pieces of a scene's place, from far to near, with what this scene changes about them. */
export function piecePoses(project: Project, scene: Scene): ThingPose[] {
  const pieces = placeOf(project, scene)?.pieces ?? [];
  return pieces.toSorted((a, b) => b.depth - a.depth).flatMap((piece): ThingPose[] => {
    const change = scene.pieces?.[piece.id];
    const element = project.elements.find((e) => e.id === piece.elementId);
    if (change?.hidden || element?.kind !== 'thing') return [];
    return [thingAt(project, element, {
      id: piece.id, piece: true, layer: piece.depth < 0 ? 'near' : 'far', depth: piece.depth,
      x: change?.x ?? piece.x, lift: (change?.y ?? piece.y) + groundRise(piece.depth), scale: change?.scale ?? piece.scale, facing: piece.flip ? -1 : 1,
    })];
  });
}

export const place: Kind<'place'> = {
  label: 'Place', icon: 'scene', can: {}, staged: false,
  told: 'Places: the background of a scene, with flat ground at the bottom. It is one painting, or a painting with separate things standing in it. Those can be far away, just behind the people or in front of them, and they shift against each other when the camera moves.',
};
