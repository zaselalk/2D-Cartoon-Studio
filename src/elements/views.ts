/** How each kind of element is drawn. A view is built once for a look, then given a pose for every frame. */
import { Container, Graphics, Sprite, Text, type Texture } from 'pixi.js';
import type { Caption } from '../document/captions';
import type { Drawing as Shapes } from '../document/drawing';
import type { Project } from '../document/schema';
import type { Format } from '../project';
import type { CharacterPose } from './character';
import { buildDrawing } from './drawing';
import { findElement } from './index';
import type { PicturePose } from './picture';
import { Puppet } from './puppet';
import type { TextPose } from './text';
import type { ThingPose } from './thing';
import type { Pose } from './types';
import { type CameraPose, depthShift } from './world';

export interface View {
  root: Container;
  /** The part that shows how large it is, when that is not all of it. */
  body?: Container;
  apply(pose: Pose, camera: CameraPose): void;
}
interface Context {
  project: Project;
  format: Format;
  picture: (assetId: string | undefined) => Texture | undefined;
}
interface Drawing<P extends Pose> {
  /** Changes when the view has to be built again. */
  lookOf: (pose: P, context: Context) => string;
  make: (pose: P, context: Context) => { root: Container; body?: Container; apply(pose: P, camera: CameraPose): void };
}

const FONT = ['Segoe UI', 'Nirmala UI', 'Iskoola Pota', 'Noto Sans', 'Arial', 'sans-serif'];
const INK = 0x2b2233;
/** How far something slides on its way in or out. */
const SLIDE = 260;

/** Drawings are never changed in place, so each one can be told apart by a number instead of being compared in full every frame. */
const numbers = new WeakMap<Shapes, number>();
let lastNumber = 0;
const numberOf = (drawing: Shapes) => {
  let number = numbers.get(drawing);
  if (number === undefined) numbers.set(drawing, number = lastNumber += 1);
  return number;
};

// --- Characters --------------------------------------------------------------

const looks = ({ id }: CharacterPose, { project }: Context) => {
  const element = findElement(project, id);
  return element?.kind === 'character' ? element : null;
};
const character: Drawing<CharacterPose> = {
  lookOf(pose, context) {
    const { look, parts = {} } = looks(pose, context)!;
    return JSON.stringify([look, ...Object.entries(parts).map(([slot, { drawing, about: _, ...rest }]) => [slot, numberOf(drawing), rest])]);
  },
  make(pose, context) {
    const { look, parts } = looks(pose, context)!;
    return new Puppet(look, parts);
  },
};

// --- Stand-ins ---------------------------------------------------------------

/** A labelled box for a picture that has not been made yet. */
function standIn(width: number, height: number, name: string) {
  const root = new Container();
  const edge = Math.max(3, Math.min(width, height) * 0.02);
  root.addChild(new Graphics().roundRect(0, 0, width, height, Math.min(width, height) * 0.08).fill({ color: 0xffffff, alpha: 0.72 }).stroke({ width: edge, color: INK }));
  const label = new Text({
    text: name || '?', resolution: 2,
    style: { fontFamily: FONT, fontWeight: '700', fontSize: 40, fill: INK, align: 'center', wordWrap: true, wordWrapWidth: Math.max(120, (width / height) * 130) },
  });
  label.anchor.set(0.5);
  label.position.set(width / 2, height / 2);
  root.addChild(label);
  const fits = Math.min((width * 0.84) / label.width, (height * 0.8) / label.height);
  /** Something huge would otherwise cover the picture with its name. `scale` is how much the stand-in itself is enlarged. */
  const write = (scale: number, y = height / 2) => { label.scale.set(Math.min(fits, 1.5 / Math.max(scale, 0.001))); label.y = y; };
  write(0.6);
  return { root, write };
}

// --- Things ------------------------------------------------------------------

const shapesOf = ({ elementId }: ThingPose, { project }: Context) => {
  const element = findElement(project, elementId);
  return element?.kind === 'thing' ? element.drawing : undefined;
};
const thing: Drawing<ThingPose> = {
  lookOf: (pose, context) => {
    if (pose.assetId) return pose.assetId;
    const shapes = shapesOf(pose, context);
    return shapes ? `drawing ${numberOf(shapes)}` : `${pose.name}@${(pose.width / pose.height).toFixed(3)}`;
  },
  make(pose, context) {
    const { assetId, name, width, height } = pose;
    const root = new Container();
    const shadow = new Graphics().ellipse(0, 0, 0.46, 1).fill({ color: 0x1d2030, alpha: 0.22 });
    const holder = new Container();
    const texture = context.picture(assetId);
    const shapes = texture ? undefined : shapesOf(pose, context);
    const box = texture || shapes ? undefined : standIn((300 * width) / height, 300, name);
    const made = texture ? { body: new Sprite(texture), width: texture.width, height: texture.height }
      : shapes ? buildDrawing(shapes) : { body: box!.root, width: (300 * width) / height, height: 300 };
    const finished = !!(texture || shapes);
    // Stands on the middle of its lower edge, so that a pose only has to place and scale it.
    const size = made.height;
    made.body.pivot.set(made.width / 2, size);
    holder.addChild(made.body);
    root.addChild(shadow, holder);
    return {
      root,
      apply(pose, camera) {
        root.position.set(pose.x + depthShift(pose.depth, camera) - pose.slide * SLIDE, pose.y);
        root.alpha = pose.alpha;
        const scale = (pose.height * pose.pop) / size;
        // Words on a stand-in would be hard to read in a mirror.
        holder.scale.set(scale * (finished ? pose.facing : 1), scale);
        // The name of something taller than the picture stays below its top edge.
        box?.write(scale, Math.min(size * 0.9, Math.max(size * 0.35, size - (pose.y - 110) / Math.max(scale, 0.001))));
        shadow.visible = pose.shadow && finished;
        shadow.scale.set(pose.width * pose.pop, Math.min(22, 6 + pose.width * 0.03));
      },
    };
  },
};

// --- Full-screen pictures ----------------------------------------------------

const picture: Drawing<PicturePose> = {
  lookOf: ({ assetId, name }) => assetId ?? name,
  make({ assetId, name }, { picture: textureOf, format: { viewWidth, viewHeight } }) {
    const root = new Container({ position: { x: viewWidth / 2, y: viewHeight / 2 } });
    const texture = textureOf(assetId);
    const width = texture?.width ?? viewWidth;
    const height = texture?.height ?? viewHeight;
    const body = new Container({ pivot: { x: width / 2, y: height / 2 } });
    if (texture) body.addChild(new Sprite(texture));
    else body.addChild(new Graphics().rect(0, 0, width, height).fill(0xd9d3e6), standIn(width, height, name).root);
    root.addChild(body);
    const cover = Math.max(viewWidth / width, viewHeight / height);
    return {
      root,
      apply(pose) {
        const scale = cover * pose.zoom;
        const spare = Math.max(0, (width * scale - viewWidth) / 2);
        body.scale.set(scale * pose.pop);
        body.x = -pose.pan * spare - pose.slide * viewWidth;
        root.alpha = pose.alpha;
      },
    };
  },
};

// --- Words -------------------------------------------------------------------

/** Size, colours, and the box behind, for each style. */
interface WordStyle { size: number; weight: '600' | '700' | '800'; fill: number; stroke?: number; box?: number; lines: number }
const STYLES: Record<TextPose['style'], WordStyle> = {
  title: { size: 104, weight: '800', fill: 0xffffff, stroke: 20, lines: 4 },
  date: { size: 148, weight: '800', fill: 0xffcb3d, stroke: 24, lines: 2 },
  fact: { size: 56, weight: '600', fill: 0xffffff, box: 0x1d1a26, lines: 6 },
  label: { size: 46, weight: '700', fill: INK, box: 0xffcb3d, lines: 2 },
};
const CAPTIONS: Record<Exclude<Caption['look'], 'off'>, WordStyle> = {
  outline: { size: 74, weight: '800', fill: 0xffffff, stroke: 18, lines: 2 },
  box: { size: 60, weight: '700', fill: 0xffffff, box: 0x1d1a26, lines: 2 },
  bright: { size: 74, weight: '800', fill: 0xffcb3d, stroke: 18, lines: 2 },
};
/** Parts of the frame that apps cover with their own buttons and titles, as fractions. */
export const SAFE_AREA: Record<Format['shape'], { top: number; right: number; bottom: number; left: number }> = {
  vertical: { top: 0.1, right: 0.14, bottom: 0.2, left: 0.04 },
  square: { top: 0.06, right: 0.06, bottom: 0.06, left: 0.06 },
  widescreen: { top: 0.06, right: 0.05, bottom: 0.08, left: 0.05 },
};
/** Set on each view, for `stackWords` to arrange them by. */
interface WordsRoot extends Container { words?: { position: TextPose['position']; height: number; slide: number } }

function write(text: string, { size, weight, fill, stroke, box, lines }: WordStyle, format: Format) {
  const safe = SAFE_AREA[format.shape];
  // The same margin on both sides keeps the words in the middle of the picture.
  const room = format.viewWidth * (1 - 2 * Math.max(safe.left, safe.right));
  const padding = box === undefined ? 0 : size * 0.55;
  const label = new Text({
    text, resolution: Math.max(0.5, format.scale),
    style: {
      fontFamily: FONT, fontWeight: weight, fontSize: size, fill, align: 'center', lineHeight: size * 1.3, padding: 24,
      wordWrap: true, wordWrapWidth: room - 2 * padding,
      ...(stroke ? { stroke: { color: INK, width: stroke, join: 'round' as const } } : {}),
    },
  });
  label.anchor.set(0.5);
  const root: WordsRoot = new Container();
  const holder = new Container();
  const fit = Math.min(1, (room - 2 * padding) / label.width, (size * 1.3 * lines) / label.height);
  label.scale.set(fit);
  const width = label.width + 2 * padding;
  const height = label.height + (box === undefined ? 0 : size * 0.6);
  if (box !== undefined) holder.addChild(new Graphics().roundRect(-width / 2, -height / 2, width, height, Math.min(28, height / 2)).fill({ color: box, alpha: box === INK ? 1 : 0.92 }));
  holder.addChild(label);
  root.addChild(holder);
  return { root, holder, height };
}

const words: Drawing<TextPose> = {
  lookOf: ({ text, style }) => `${style}/${text}`,
  make({ text, style }, { format }) {
    const { root, holder, height } = write(text, STYLES[style], format);
    return {
      root,
      apply(pose) {
        root.words = { position: pose.position, height, slide: pose.slide };
        root.alpha = pose.alpha;
        holder.scale.set(pose.pop);
      },
    };
  },
};

export interface CaptionView { root: Container; look: string; height: number; holder: Container }
export const captionLook = ({ text, look }: Caption) => `${look}/${text}`;
export function makeCaption(caption: Caption, format: Format): CaptionView {
  const style = CAPTIONS[caption.look as keyof typeof CAPTIONS];
  // A wide picture is low, so the same letters would cover much more of it.
  return { ...write(caption.text, format.shape === 'widescreen' ? { ...style, size: style.size * 0.75, stroke: style.stroke && style.stroke * 0.75 } : style, format), look: captionLook(caption) };
}

const GAP = 18;

/** Puts a caption as low as the safe area allows, above any words that are already there. Goes after `stackWords`. */
export function placeCaption(layer: Container, { root, height }: CaptionView, format: Format): void {
  const lowest = format.viewHeight * (1 - SAFE_AREA[format.shape].bottom) - height;
  const taken = layer.children.flatMap((c) => { const w = (c as WordsRoot).words; return w ? [{ top: c.y - w.height / 2 - GAP, bottom: c.y + w.height / 2 + GAP }] : []; }).sort((a, b) => b.top - a.top);
  let top = lowest;
  for (const x of taken) if (top < x.bottom && top + height > x.top) top = x.top - height;
  // With words everywhere there is no good place, and then the usual one is the least surprising.
  root.position.set(format.viewWidth / 2, (top < format.viewHeight * SAFE_AREA[format.shape].top ? lowest : top) + height / 2);
}

/** Puts the words in view inside the safe area, one under another where they share a place. */
export function stackWords(layer: Container, format: Format): void {
  const safe = SAFE_AREA[format.shape];
  for (const position of ['top', 'middle', 'bottom'] as const) {
    const group = layer.children.filter((c): c is WordsRoot => (c as WordsRoot).words?.position === position);
    const total = group.reduce((sum, c) => sum + c.words!.height + GAP, -GAP);
    let y = position === 'top' ? format.viewHeight * safe.top
      : position === 'bottom' ? format.viewHeight * (1 - safe.bottom) - total : (format.viewHeight - total) / 2;
    for (const child of group) {
      const { height, slide } = child.words!;
      child.position.set(format.viewWidth / 2 - slide * SLIDE, y + height / 2);
      y += height + GAP;
    }
  }
}

export const VIEWS = { character, thing, picture, text: words } as unknown as Record<Pose['kind'], Drawing<Pose>>;
