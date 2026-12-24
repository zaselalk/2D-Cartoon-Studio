import type { PlacedClip } from '../document/layout.ts';
import type { Element, ElementKind, ElementOf, Placed, Project, Scene } from '../document/schema.ts';
import type { IconName } from '../Icon';
import type { CharacterPose } from './character.ts';
import type { PicturePose } from './picture.ts';
import type { TextPose } from './text.ts';
import type { ThingPose } from './thing.ts';

/** From back to front. `behindAll` and `overAll` fill the frame whatever the camera does; `words` go over everything. */
export const LAYERS = ['far', 'behindAll', 'behind', 'cast', 'front', 'near', 'overAll', 'words'] as const;
export type Layer = (typeof LAYERS)[number];

/** What a pose function may look at. Nothing else: the same moment must always give the same picture. */
export interface PoseContext {
  project: Project;
  scene: Scene;
  /** How the element is when the scene starts. */
  placed: Placed;
  /** This element's clips, in order of their start. */
  clips: PlacedClip[];
  /** Seconds into the scene. */
  t: number;
  /** Length of the scene. */
  duration: number;
  language: string;
}

export type Pose = CharacterPose | ThingPose | PicturePose | TextPose;

/** The kinds of clip an element can be given. */
export interface Abilities { speak?: boolean; act?: boolean; feel?: boolean; show?: boolean; move?: boolean }

/**
 * What the studio knows about one kind of element. The editor and the timeline go
 * by this, so a new kind needs an entry in the schema, one of these, a way to draw
 * it in `views.ts` and a settings panel in `editor/ElementSettings.tsx`.
 */
export interface Kind<K extends ElementKind> {
  label: string;
  icon: IconName;
  can: Abilities;
  /** What AI is told about it: what it is, all it can do, and what it cannot. */
  told: string;
  /** Whether scenes list it in `placed`. A narrator is only heard, and a place is a scene's background. */
  staged: boolean;
  /** Null while it is out of view. */
  pose?: (element: ElementOf<K>, context: PoseContext) => Pose | null;
}
export type AnyKind = Kind<Element['kind']>;
