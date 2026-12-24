/** Words on screen, drawn by the studio so that the spelling is always right. */
import type { ElementOf } from '../document/schema';
import { shownAt } from './shown';
import type { Kind, PoseContext } from './types';

export interface TextPose {
  kind: 'text';
  id: string;
  layer: 'words';
  text: string;
  style: ElementOf<'text'>['style'];
  position: ElementOf<'text'>['position'];
  alpha: number;
  pop: number;
  slide: number;
}

/** The words in a language, or in any language that has some. */
export const wordsOf = ({ versions }: ElementOf<'text'>, language: string): string =>
  versions[language]?.text.trim() || Object.values(versions).find((v) => v.text.trim())?.text.trim() || '';

function textPose(element: ElementOf<'text'>, { clips, t, duration, language }: PoseContext): TextPose | null {
  const shown = shownAt(clips, t, duration);
  const text = wordsOf(element, language);
  if (!shown || !text) return null;
  const { alpha, pop, slide } = shown;
  return { kind: 'text', id: element.id, layer: 'words', text, style: element.style, position: element.position, alpha, pop, slide };
}

export const text: Kind<'text'> = { label: 'Text', icon: 'text', can: { show: true }, staged: true, pose: textPose };
