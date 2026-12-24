/** Small pictures of one character on their own, to see what they would look like before anything changes. */
import { useEffect, useState } from 'react';
import type { Character, Project } from '../document/schema';
import { blankProject, makePlace } from '../document/templates';
import { smallStage, snapshot } from '../pictures';
import type { Stage } from '../stage';

/** When the character in `alone` does what. */
export const MOMENTS = { standing: 0.4, waving: 1.9, walking: 3.75, facing: 5.5 } as const;
export type Moment = keyof typeof MOMENTS;

/** The character by themself, standing, then waving, then walking, and then looking at us. */
export function alone(character: Character): Project {
  const empty = blankProject({ name: 'Portrait', shape: 'square', resolution: 1080 });
  const place = makePlace({ kind: 'color', sky: '#dfe6ee', ground: '#c3ccd6' });
  const elementId = character.id;
  return {
    ...empty, elements: [character, place],
    scenes: [{
      ...empty.scenes[0], placeId: place.id, placed: [{ elementId, x: 900, facing: 'right' }], duration: 6,
      clips: [
        { id: 'shot', type: 'camera', shot: 'medium', target: elementId, ease: 0, duration: 6, start: { at: 0 } },
        { id: 'wave', type: 'action', elementId, action: 'wave', duration: 1.8, start: { at: 1 } },
        { id: 'walk', type: 'action', elementId, action: 'walkTo', toX: 1200, duration: 1.6, start: { at: 3 } },
        { id: 'turn', type: 'action', elementId, action: 'turn', facing: 'viewer', duration: 0.5, start: { at: 4.8 } },
      ],
    }],
  };
}

/** Pictures of characters at some moments. Empty until they are drawn. */
export function usePortraits(wanted: { character: Character; moment: Moment }[]): string[] {
  const [pictures, setPictures] = useState<string[]>([]);
  const key = JSON.stringify(wanted);
  useEffect(() => {
    let cancelled = false;
    let stage: Stage | null = null;
    (async () => {
      stage = await smallStage('square');
      const made: string[] = [];
      for (const { character, moment } of JSON.parse(key) as typeof wanted) {
        if (cancelled) break;
        await stage.setProject(alone(character));
        made.push(snapshot(stage, MOMENTS[moment]));
      }
      if (!cancelled) setPictures(made);
    })().catch(() => {}).finally(() => stage?.destroy());
    return () => { cancelled = true; };
  }, [key]);
  return pictures;
}
