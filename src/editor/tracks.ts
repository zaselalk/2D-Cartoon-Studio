/** Which clips belong to which ability, and so which rows an element has in the timeline. */
import type { Clip, Element, Project, Scene } from '../document/schema';
import { abilitiesOf, isStaged } from '../elements';
import type { Abilities } from '../elements/types';

export type ElementClipType = Extract<Clip, { elementId: string }>['type'];

export const ABILITY_OF: Record<ElementClipType, keyof Abilities> = { dialogue: 'speak', action: 'act', expression: 'feel', show: 'show', move: 'move' };
const ROW_LABELS: Record<ElementClipType, string> = { dialogue: 'Voice', action: 'Action', expression: 'Face', show: 'Shown', move: 'Moves' };

export const tracksOf = (element: Element): { type: ElementClipType; label: string }[] =>
  (Object.keys(ABILITY_OF) as ElementClipType[]).filter((type) => abilitiesOf(element)[ABILITY_OF[type]]).map((type) => ({ type, label: ROW_LABELS[type] }));

/** Everyone and everything in a scene that clips can be added for, and those that are only heard. */
export function actorsIn(project: Project, scene: Scene): Element[] {
  const able = project.elements.filter((e) => tracksOf(e).length > 0);
  const here = able.filter((e) => !isStaged(e) || scene.placed.some((c) => c.elementId === e.id));
  // Adding something for one that is not in the scene yet brings it in.
  return here.length > 0 ? here : able;
}

/** Who new clips are for: what is chosen, or else someone in the scene, characters first. */
export function actorFor(project: Project, scene: Scene, chosen: string | undefined): Element | undefined {
  const element = project.elements.find((e) => e.id === chosen);
  if (element && tracksOf(element).length > 0) return element;
  const actors = actorsIn(project, scene);
  return actors.find((e) => e.kind === 'character') ?? actors.find(isStaged) ?? actors[0];
}
