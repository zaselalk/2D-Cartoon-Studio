/** Sums for an even soundtrack: how loud a voice is, and keeping the loudest moments from breaking up. */

/** Loudness voices are brought to, as the average strength of what is spoken. */
const VOICE = 0.14;
/** A voice that is almost silent is not blown up into noise. */
const MOST_GAIN = 6;
/** Highest peak that survives being turned into a small file. */
const PEAK = 0.89;
/** Samples that are looked at together. */
const BLOCK = 240;

/** How strong a voice is while it speaks. The pauses between words do not count. */
export function strength(channels: Float32Array[]): number {
  const blocks: number[] = [];
  const length = channels[0]?.length ?? 0;
  const size = BLOCK * 10;
  for (let from = 0; from < length; from += size) {
    const to = Math.min(length, from + size);
    let sum = 0;
    for (const data of channels) for (let i = from; i < to; i += 1) sum += data[i] ** 2;
    blocks.push(sum / ((to - from) * channels.length));
  }
  const loudest = Math.max(0, ...blocks);
  const spoken = blocks.filter((b) => b > loudest / 100);
  return spoken.length ? Math.sqrt(spoken.reduce((sum, b) => sum + b, 0) / spoken.length) : 0;
}

export function voiceGain(channels: Float32Array[]): number {
  const now = strength(channels);
  return now > 0.001 ? Math.min(MOST_GAIN, VOICE / now) : 1;
}

/** Turns the sound down just before and after moments that are too loud, so that nothing crackles. Changes the samples. */
export function limitPeaks(channels: Float32Array[]): void {
  const length = channels[0]?.length ?? 0;
  const count = Math.ceil(length / BLOCK);
  const needed = Array.from({ length: count }, (_, b) => {
    let peak = 0;
    for (const data of channels) for (let i = b * BLOCK; i < Math.min(length, (b + 1) * BLOCK); i += 1) peak = Math.max(peak, Math.abs(data[i]));
    return peak > PEAK ? PEAK / peak : 1;
  });
  if (needed.every((g) => g === 1)) return;
  const HALF = 8;
  const around = (values: number[], b: number, reach: number) => values.slice(Math.max(0, b - reach), b + reach + 1);
  const held = needed.map((_, b) => Math.min(...around(needed, b, HALF + 1)));
  const smooth = held.map((_, b) => { const near = around(held, b, HALF); return near.reduce((sum, g) => sum + g, 0) / near.length; });
  for (const data of channels) {
    for (let i = 0; i < length; i += 1) {
      const at = i / BLOCK - 0.5;
      const b = Math.max(0, Math.floor(at));
      const next = Math.min(count - 1, b + 1);
      data[i] *= smooth[b] + (smooth[next] - smooth[b]) * Math.min(1, Math.max(0, at - b));
    }
  }
}

/** Stretches of time closer together than `gap`, joined. */
export function joinSpans(spans: [number, number][], gap: number): [number, number][] {
  const joined: [number, number][] = [];
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    const last = joined.at(-1);
    if (last && from - last[1] < gap) last[1] = Math.max(last[1], to);
    else joined.push([from, to]);
  }
  return joined;
}
