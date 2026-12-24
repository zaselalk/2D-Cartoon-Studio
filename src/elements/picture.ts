/** Pictures that fill the frame, such as a painted moment a narrator talks about. */
import type { ElementOf } from '../document/schema.ts';
import { shownAt } from './shown.ts';
import type { Kind, PoseContext } from './types.ts';

export interface PicturePose {
  kind: 'picture';
  id: string;
  layer: 'behindAll' | 'overAll';
  assetId?: string;
  name: string;
  /** 1 just fills the frame. */
  zoom: number;
  /** From -1, showing the left edge, to 1, showing the right. */
  pan: number;
  alpha: number;
  pop: number;
  slide: number;
}

const ZOOM = 0.16;

function picturePose(element: ElementOf<'picture'>, { project, placed, clips, t, duration }: PoseContext): PicturePose | null {
  const shown = shownAt(clips, t, duration);
  if (!shown) return null;
  const { alpha, pop, slide, from, to } = shown;
  const k = Math.min(1, Math.max(0, (t - from) / Math.max(0.1, Math.min(to, duration) - from)));
  const { motion } = element;
  const panning = motion === 'panLeft' ? 1 - 2 * k : motion === 'panRight' ? 2 * k - 1 : 0;
  return {
    kind: 'picture', id: element.id, layer: placed.layer === 'behind' ? 'behindAll' : 'overAll', name: element.name,
    assetId: project.assets.find((a) => a.id === element.assetId)?.id,
    zoom: motion === 'zoomIn' ? 1 + ZOOM * k : motion === 'zoomOut' ? 1 + ZOOM * (1 - k) : motion === 'still' ? 1 : 1 + ZOOM,
    pan: panning, alpha, pop, slide,
  };
}

export const picture: Kind<'picture'> = {
  label: 'Picture', icon: 'picture', can: { show: true }, staged: true, pose: picturePose,
  told: 'Pictures: one painted moment that fills the whole frame and hides the scene while it is shown, slowly zoomed or glided over. Good for what people cannot act out, such as a battle, a building or a crowd. Nothing in it moves by itself.',
};
