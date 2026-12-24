/** Cars, trees, animals, a throne: a picture that can be placed, moved and resized. */
import { ratioOf } from '../document/drawing.ts';
import type { PlacedClip } from '../document/layout.ts';
import type { ClipOf, ElementOf, Project } from '../document/schema.ts';
import { shownAt } from './shown.ts';
import type { Kind, Layer, PoseContext } from './types.ts';
import { GROUND, lerp, PERSON, ramp } from './world.ts';

export interface ThingPose {
  kind: 'thing';
  /** Id of the element, or of the piece when it is part of a place. */
  id: string;
  piece: boolean;
  elementId: string;
  assetId?: string;
  /** Written on the stand-in while there is no picture. */
  name: string;
  layer: Layer;
  /** See `depthShift`. 0 for anything that is not part of a place. */
  depth: number;
  /** Middle of its lower edge. */
  x: number;
  y: number;
  width: number;
  height: number;
  facing: 1 | -1;
  alpha: number;
  pop: number;
  slide: number;
  /** Things standing on the ground among the characters have one. */
  shadow: boolean;
}

interface Spot { id: string; piece: boolean; layer: Layer; depth: number; x: number; lift: number; scale: number; facing: 1 | -1 }

/** Width compared with height: of its picture, or else its drawing, or else its stand-in. */
export function shapeOf(project: Project, element: ElementOf<'thing'>): number {
  const asset = project.assets.find((a) => a.id === element.assetId);
  return asset?.width && asset.height ? asset.width / asset.height : !asset && element.drawing ? ratioOf(element.drawing) : element.ratio;
}

export function thingAt(project: Project, element: ElementOf<'thing'>, { lift, scale, ...spot }: Spot): ThingPose {
  const asset = project.assets.find((a) => a.id === element.assetId);
  const height = element.height * PERSON * scale;
  return {
    kind: 'thing', elementId: element.id, assetId: asset?.id, name: element.name, ...spot,
    y: GROUND - lift, width: height * shapeOf(project, element), height, alpha: 1, pop: 1, slide: 0, shadow: !spot.piece && Math.abs(lift) < 3,
  };
}

/** Where moves have brought something by a moment. */
export function glide<S extends { x: number; y: number; scale: number }>(from: S, clips: PlacedClip[], t: number): S {
  let { x, y, scale } = from;
  const moves = clips.filter((c): c is PlacedClip<ClipOf<'move'>> => c.clip.type === 'move' && c.start <= t);
  moves.forEach(({ clip, start, end }, i) => {
    // A new move takes over from one that is still going.
    const k = ramp(Math.min(t, moves[i + 1]?.start ?? Infinity), start, end);
    x = lerp(x, clip.toX ?? x, k);
    y = lerp(y, clip.toY ?? y, k);
    scale = lerp(scale, clip.toScale ?? scale, k);
  });
  return { ...from, x, y, scale };
}

function thingPose(element: ElementOf<'thing'>, { project, placed, clips, t, duration }: PoseContext): ThingPose {
  // Even out of view it has a place, which the camera may already be moving to.
  const { alpha, pop, slide } = shownAt(clips, t, duration) ?? { alpha: 0, pop: 1, slide: 0 };
  const { x, y, scale } = glide({ x: placed.x, y: placed.y ?? 0, scale: placed.scale ?? 1 }, clips, t);
  return {
    ...thingAt(project, element, {
      id: element.id, piece: false, layer: placed.layer === 'front' ? 'front' : 'behind', depth: 0, x, lift: y, scale, facing: placed.facing === 'left' ? -1 : 1,
    }),
    alpha, pop, slide,
  };
}

export const thing: Kind<'thing'> = {
  label: 'Thing', icon: 'thing', can: { show: true, move: true }, staged: true, pose: thingPose,
  told: 'Things: anything else that stands in a scene, such as a car, an animal, a tree or a throne. Each can appear, leave, glide somewhere else, rise, grow and shrink, behind the people or in front of them. It moves as one stiff picture: wheels do not turn, legs do not walk, doors do not open.',
};
