/** Which clips belong to which ability, and so which rows an element has in the timeline. */
import type { Clip, Element, Project, Scene } from '../document/schema';
import { abilitiesOf, isStaged } from '../elements';
import type { Abilities } from '../elements/types';

export type ElementClipType = Extract<Clip, { elementId: string }>['type'];

export const ABILITY_OF: Record<ElementClipType, keyof Abilities> = { dialogue: 'speak', action: 'act', expression: 'feel', show: 'show', move: 'move' };
const ROW_LABELS: Record<ElementClipType, string> = { dialogue: 'Voice', action: 'Action', expression: 'Face', show: 'Shown', move: 'Moves' };

export const tracksOf = (element: Element): { type: ElementClipType; label: string }[] =>
  (Object.keys(ABILITY_OF) as ElementClipType[]).filter((type) => abilitiesOf(element)[ABILITY_OF[type]]).map((type) => ({ type, label: ROW_LABELS[type] }));

/** Who a new clip of a type is for: the chosen element if it can, or else the first in the scene that can. */
export function actorFor(project: Project, scene: Scene, type: ElementClipType, chosen: string | undefined): Element | undefined {
  const able = project.elements.filter((e) => abilitiesOf(e)[ABILITY_OF[type]]);
  return able.find((e) => e.id === chosen)
    ?? scene.placed.map((c) => able.find((e) => e.id === c.elementId)).find((e) => e !== undefined)
    ?? able.find((e) => !isStaged(e));
}
