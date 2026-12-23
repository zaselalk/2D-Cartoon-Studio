import type { Project } from './document/schema';

export type Shape = Project['shape'];
export type Resolution = Project['resolution'];

export const SHAPES: Record<Shape, { label: string; hint: string; ratio: [number, number] }> = {
  vertical: { label: 'Shorts', hint: 'Vertical 9:16, for YouTube Shorts, TikTok and Reels', ratio: [9, 16] },
  widescreen: { label: 'Widescreen', hint: 'Horizontal 16:9, for regular YouTube videos', ratio: [16, 9] },
  square: { label: 'Square', hint: 'Square 1:1, for feed posts', ratio: [1, 1] },
};

/** Resolution is the length of the short side in pixels. */
export const RESOLUTIONS: Record<Resolution, string> = {
  720: '720p, smaller files',
  1080: '1080p, recommended',
  2160: '4K, slower and larger',
};

/** Scenes are laid out on a canvas whose short side is always this long, then scaled to the output. */
export const DESIGN_SHORT_SIDE = 1080;

export interface Format {
  shape: Shape;
  /** Output size in pixels. */
  width: number;
  height: number;
  /** Output pixels per design unit. */
  scale: number;
  /** Size of the frame in design units. */
  viewWidth: number;
  viewHeight: number;
}

export function formatOf({ shape, resolution }: Pick<Project, 'shape' | 'resolution'>): Format {
  const [w, h] = SHAPES[shape].ratio;
  const unit = resolution / Math.min(w, h);
  const width = Math.round(w * unit);
  const height = Math.round(h * unit);
  const scale = resolution / DESIGN_SHORT_SIDE;
  return { shape, width, height, scale, viewWidth: width / scale, viewHeight: height / scale };
}
