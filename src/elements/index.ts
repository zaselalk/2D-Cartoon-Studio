/** Every kind of element there is. */
import type { Element, ElementKind, ElementOf, Project, Speaker } from '../document/schema.ts';
import { character } from './character.ts';
import { narrator } from './narrator.ts';
import { picture } from './picture.ts';
import { place } from './place.ts';
import { text } from './text.ts';
import { thing } from './thing.ts';
import type { Kind, Pose, PoseContext } from './types.ts';

export const KINDS: { [K in ElementKind]: Kind<K> } = { character, narrator, thing, picture, text, place };

/** What a cartoon can show, as AI is told. It follows from the kinds above, so it never promises what the studio cannot do. */
export const WHAT_IS_POSSIBLE = Object.values(KINDS).map((k) => `- ${k.told}`).join('\n');

export const abilitiesOf = (element: Element) => KINDS[element.kind].can;
export const isStaged = (element: Element) => KINDS[element.kind].staged;
export const isSpeaker = (element: Element): element is Speaker => !!KINDS[element.kind].can.speak;

export const poseOf = (element: Element, context: PoseContext): Pose | null =>
  (KINDS[element.kind].pose as ((e: Element, c: PoseContext) => Pose | null) | undefined)?.(element, context) ?? null;

export const findElement = (p: Project, id: string | undefined) => p.elements.find((e) => e.id === id);
export const elementsOf = <K extends ElementKind>(p: Project, kind: K) => p.elements.filter((e): e is ElementOf<K> => e.kind === kind);
export const speakersOf = (p: Project) => p.elements.filter(isSpeaker);
export const nameOf = (p: Project, id: string | undefined) => findElement(p, id)?.name ?? '';
