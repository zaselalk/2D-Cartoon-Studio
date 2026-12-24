/**
 * Takes a painted thing off its background, on this computer. Models that can leave
 * the background out only need trimming; for the others it was painted in one plain
 * colour, which is removed here without leaving a rim of it on the edges.
 */
export interface Pixels { width: number; height: number; /** Red, green, blue and alpha for each pixel. */ data: Uint8ClampedArray }

export interface Cutout {
  picture: Pixels;
  /** What may be wrong with it, in words for the user. */
  problem?: string;
}

/** Closer than this to the background colour is background. Painted flat colours vary a little. */
const SAME = 60;
/** How far from the background an edge can still be mixed with it, in pixels. */
const EDGE = 2;
/** A line up to about twice this wide can be told from a shadow, in pixels. */
const THIN = 5;

type Rgb = [number, number, number];
const median = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
const chroma = ([r, g, b]: Rgb) => Math.max(r, g, b) - Math.min(r, g, b);
const hue = ([r, g, b]: Rgb) => Math.atan2(Math.sqrt(3) * (g - b), 2 * r - g - b);

function* border(width: number, height: number): Generator<number> {
  for (let x = 0; x < width; x += 1) { yield x; yield (height - 1) * width + x; }
  for (let y = 1; y < height - 1; y += 1) { yield y * width; yield y * width + width - 1; }
}

const isVivid = (key: Rgb) => chroma(key) > 120;
const colorAt = ({ data }: Pixels, i: number): Rgb => [data[i * 4], data[i * 4 + 1], data[i * 4 + 2]];
const turnOf = (a: Rgb, b: Rgb) => { const turn = Math.abs(hue(a) - hue(b)); return Math.min(turn, 2 * Math.PI - turn); };
/** The most of a vivid background colour that a colour can have in it, 0 to 1. */
const spillOf = (color: Rgb, key: Rgb) =>
  Math.max(0, Math.min(...color.filter((_, c) => key[c] > 127)) - Math.max(...color.filter((_, c) => key[c] <= 127))) / chroma(key);
const without = (color: Rgb, key: Rgb, spill: number) => color.map((v, c) => Math.round((v - spill * key[c]) / Math.max(0.001, 1 - spill))) as Rgb;

/** Marks every pixel of the background with 1. */
function backgroundOf({ width, height, data }: Pixels, key: Rgb): Uint8Array {
  const vivid = isVivid(key);
  const isKey = (i: number) => {
    const color = colorAt({ width, height, data }, i);
    if (Math.hypot(color[0] - key[0], color[1] - key[1], color[2] - key[2]) < SAME) return true;
    if (!vivid) return false;
    // The same colour in shadow, such as where the thing stands.
    const top = Math.max(...color);
    return top > 90 && chroma(color) / top > 0.72 && turnOf(color, key) < 0.2;
  };
  const back = new Uint8Array(width * height);
  if (vivid) {
    // Nothing else has this colour, so gaps that are closed all round are found too.
    for (let i = 0; i < back.length; i += 1) back[i] = isKey(i) ? 1 : 0;
    // A thin dark line, such as a spoke, looks like the colour in shadow. But the plain colour is bright again on both sides of it.
    const light = (i: number) => Math.max(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
    const brighter = (i: number, dx: number, dy: number) => {
      const [x, y] = [i % width, Math.floor(i / width)];
      for (let k = 1; k <= THIN; k += 1) {
        const [nx, ny] = [x + dx * k, y + dy * k];
        if (nx < 0 || ny < 0 || nx >= width || ny >= height) return false;
        const n = ny * width + nx;
        if (back[n] && light(n) - light(i) > 40) return true;
      }
      return false;
    };
    const lines: number[] = [];
    for (let i = 0; i < back.length; i += 1) {
      if (back[i] && light(i) < 215 && [[1, 0], [0, 1]].some(([dx, dy]) => brighter(i, dx, dy) && brighter(i, -dx, -dy))) lines.push(i);
    }
    for (const i of lines) back[i] = 0;
    return back;
  }
  // White or grey may well be part of the thing, so only what is joined to the edge of the picture goes.
  const queue = [...border(width, height)].filter(isKey);
  queue.forEach((i) => { back[i] = 1; });
  for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
    const x = i % width;
    for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
      if (n >= 0 && n < back.length && !back[n] && isKey(n)) { back[n] = 1; queue.push(n); }
    }
  }
  return back;
}

/** Removes the background, and works out for pixels on the edge how much of them is the thing and in what colour. */
function removeColor(picture: Pixels, key: Rgb): Pixels {
  const { width, height, data } = picture;
  const back = backgroundOf(picture, key);
  const out = new Uint8ClampedArray(data);
  /** 1 next to the background, 2 one step further in, 0 well inside. */
  const depth = new Uint8Array(back.length);
  for (let step = 1; step <= EDGE; step += 1) {
    for (let i = 0; i < back.length; i += 1) {
      if (back[i] || depth[i]) continue;
      const x = i % width;
      const touches = (n: number) => (step === 1 ? back[n] === 1 : depth[n] === step - 1);
      if ((x > 0 && touches(i - 1)) || (x < width - 1 && touches(i + 1)) || (i >= width && touches(i - width)) || (i + width < back.length && touches(i + width))) depth[i] = step;
    }
  }
  const away = (n: number) => Math.hypot(data[n * 4] - key[0], data[n * 4 + 1] - key[1], data[n * 4 + 2] - key[2]);
  for (let i = 0; i < back.length; i += 1) {
    if (back[i]) { out.fill(0, i * 4, i * 4 + 4); continue; }
    if (!depth[i]) continue;
    // The pure colour is what lies deeper in. A line too thin to have an inside goes by its strongest pixel.
    let best = i;
    let score = -1;
    const [x, y] = [i % width, Math.floor(i / width)];
    for (let ny = Math.max(0, y - 3); ny <= Math.min(height - 1, y + 3); ny += 1) {
      for (let nx = Math.max(0, x - 3); nx <= Math.min(width - 1, x + 3); nx += 1) {
        const n = ny * width + nx;
        if (back[n]) continue;
        const value = depth[n] === 0 ? 10_000 - Math.hypot(nx - x, ny - y) : away(n);
        if (value > score) { score = value; best = n; }
      }
    }
    if (depth[best] && isVivid(key)) {
      // Even its strongest pixel has some of the background in it. Take out all there can be.
      const color = colorAt(picture, i);
      const spill = spillOf(color, key);
      if (spill >= 0.03) out.set([...without(color, key, spill), Math.round((1 - spill) * 255)], i * 4);
      continue;
    }
    let inside = colorAt(picture, best);
    // Between hairs and in narrow gaps the inside is tinted as well.
    if (isVivid(key) && turnOf(inside, key) < 0.35) inside = without(inside, key, spillOf(inside, key));
    const pure = inside.map((v, c) => v - key[c]);
    const length = pure.reduce((sum, v) => sum + v * v, 0);
    const mixed = [0, 1, 2].reduce((sum, c) => sum + (data[i * 4 + c] - key[c]) * pure[c], 0);
    const share = length ? Math.max(0, Math.min(1, mixed / length)) : 1;
    if (share > 0.97) continue;
    out.set([...inside, Math.round(share * 255)], i * 4);
  }
  return { width, height, data: out };
}

/** Clears specks that belong to nothing, and finds the box around the rest. */
function tidy({ width, height, data }: Pixels): { box: [number, number, number, number]; share: number } | null {
  const seen = new Uint8Array(width * height);
  const parts: number[][] = [];
  for (let from = 0; from < seen.length; from += 1) {
    if (seen[from] || data[from * 4 + 3] < 24) continue;
    const part = [from];
    seen[from] = 1;
    for (let k = 0; k < part.length; k += 1) {
      const i = part[k];
      const x = i % width;
      for (const n of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (n >= 0 && n < seen.length && !seen[n] && data[n * 4 + 3] >= 24) { seen[n] = 1; part.push(n); }
      }
    }
    parts.push(part);
  }
  const largest = parts.reduce((max, p) => Math.max(max, p.length), 0);
  if (largest === 0) return null;
  const box: [number, number, number, number] = [width, height, 0, 0];
  let count = 0;
  for (const part of parts) {
    if (part.length < largest * 0.002) { for (const i of part) data.fill(0, i * 4, i * 4 + 4); continue; }
    count += part.length;
    for (const i of part) {
      const [x, y] = [i % width, Math.floor(i / width)];
      box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], y); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], y);
    }
  }
  return { box, share: count / (width * height) };
}

export function cutOut(picture: Pixels): Cutout {
  const { width, height, data } = picture;
  const edge = [...border(width, height)];
  const clear = edge.filter((i) => data[i * 4 + 3] < 24).length / edge.length;
  let made: Pixels = { width, height, data: new Uint8ClampedArray(data) };
  let plain = 1;
  if (clear < 0.5) {
    const key = [0, 1, 2].map((c) => median(edge.map((i) => data[i * 4 + c]))) as Rgb;
    made = removeColor(picture, key);
    plain = edge.filter((i) => made.data[i * 4 + 3] < 24).length / edge.length;
  }
  const found = tidy(made);
  if (!found) return { picture, problem: 'Nothing was left after removing the background, so it is shown as it was painted.' };
  const { box: [left, top, right, bottom], share } = found;
  const w = right - left + 1;
  const h = bottom - top + 1;
  const trimmed = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y += 1) trimmed.set(made.data.subarray(((top + y) * width + left) * 4, ((top + y) * width + left + w) * 4), y * w * 4);
  const problem = share > 0.93 || plain < 0.5 ? 'It has no plain background, so some of that may still be around it.'
    : left === 0 || top === 0 || right === width - 1 || bottom === height - 1 ? 'It reaches the edge of the picture, so part of it may be cut off.'
      : share < 0.02 ? 'Very little was left after removing the background.' : undefined;
  return { picture: { width: w, height: h, data: trimmed }, ...(problem ? { problem } : {}) };
}

const PINKISH = /\b(pink|purple|violet|magenta|lilac|lavender|fuchsia|flowers?|lotus|orchid|rose)\b/i;
/** A background colour the thing itself is unlikely to have. */
export const plainColorFor = (words: string): string => (PINKISH.test(words) ? '#00ff00' : '#ff00ff');
