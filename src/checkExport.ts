import { ALL_FORMATS, BlobSource, CanvasSink, Input } from 'mediabunny';
import { FPS, layoutProject } from './document/layout';
import type { Project } from './document/schema';
import { syncTimes } from './evaluate';
import { formatOf, type Format } from './project';
import { Stage, syncLight } from './stage';

export interface CheckItem {
  label: string;
  ok: boolean;
  detail: string;
}

/** Frames are compared at this reduced short-side length. */
const COMPARE_SHORT_SIDE = 270;
/** Smallest frame-to-frame change (0-255) that stands out from compression noise. */
const MIN_NEIGHBOUR_CHANGE = 0.25;

function pixels(source: CanvasImageSource, format: Format): Uint8ClampedArray {
  const k = COMPARE_SHORT_SIDE / Math.min(format.width, format.height);
  const canvas = new OffscreenCanvas(format.width * k, format.height * k);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
  return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
}

/** Mean difference per colour channel, 0-255. */
function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
  let sum = 0;
  for (let i = 0; i < a.length; i += 1) if (i % 4 !== 3) sum += Math.abs(a[i] - b[i]);
  return sum / ((a.length / 4) * 3);
}

/** Start time of every beep, found in the sound as a player would decode it. */
async function findBeeps(blob: Blob): Promise<number[]> {
  const context = new OfflineAudioContext(1, 1, 48000);
  const audio = await context.decodeAudioData(await blob.arrayBuffer());
  const data = audio.getChannelData(0);
  const starts: number[] = [];
  let quietUntil = -1;
  for (let i = 0; i < data.length; i += 1) {
    if (Math.abs(data[i]) > 0.25) {
      if (i > quietUntil) starts.push(i / audio.sampleRate);
      quietUntil = i + 0.2 * audio.sampleRate;
    }
  }
  return starts;
}

/** Decodes the finished MP4 again and measures it against the scene. */
export async function checkExport(blob: Blob, project: Project): Promise<CheckItem[]> {
  const format = formatOf(project);
  const { duration, frameCount } = layoutProject(project);
  const marks = project.syncTest ? syncTimes(duration) : [];
  // At most about 60 comparisons, however long the cartoon is.
  const compareEvery = Math.max(10, Math.ceil(frameCount / 60));
  const input = new Input({ formats: ALL_FORMATS, source: new BlobSource(blob) });
  const video = await input.getPrimaryVideoTrack();
  const audio = await input.getPrimaryAudioTrack();
  if (!video || !audio) {
    return [{ label: 'Tracks', ok: false, detail: `video: ${!!video}, audio: ${!!audio}` }];
  }

  const stage = await Stage.forProject(project);
  const light = syncLight(format);
  const flashes: number[] = [];
  const diffs: number[] = [];
  let frames = 0;
  let ordered = 0;
  let misplaced = 0;
  let lit = false;
  const probe = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true })!;
  try {
    for await (const { canvas, timestamp } of new CanvasSink(video, { poolSize: 2 }).canvases()) {
      if (marks.length > 0) {
        probe.drawImage(canvas, light.x * format.scale, light.y * format.scale, 1, 1, 0, 0, 1, 1);
        const nowLit = probe.getImageData(0, 0, 1, 1).data[0] > 128;
        if (nowLit && !lit) flashes.push(timestamp);
        lit = nowLit;
      }

      // Sampled frames must look like their own preview frame, more than like its neighbours.
      // Neighbours that barely differ (a held pose) cannot reveal a misplaced frame, so skip those.
      if (frames % compareEvery === 5) {
        const exported = pixels(canvas, format);
        const [before, own, after] = [-1, 0, 1].map((step) => {
          stage.render((frames + step) / FPS);
          return pixels(stage.canvas, format);
        });
        const same = difference(exported, own);
        diffs.push(same);
        const telling = [before, after].filter((n) => difference(n, own) >= MIN_NEIGHBOUR_CHANGE);
        if (telling.length > 0) ordered += 1;
        if (telling.some((n) => difference(exported, n) <= same)) misplaced += 1;
      }
      frames += 1;
    }
  } finally {
    stage.destroy();
  }

  const videoLength = await video.computeDuration();
  const audioLength = await audio.computeDuration();
  const width = video.displayWidth;
  const height = video.displayHeight;
  const worstDiff = Math.max(...diffs);


  const checks: CheckItem[] = [
    {
      label: 'Picture size and length',
      ok: width === format.width && height === format.height && frames === frameCount && Math.abs(videoLength - duration) < 0.001,
      detail: `${width}×${height}, ${frames} frames, ${videoLength.toFixed(3)} s`,
    },
    {
      label: 'Sound length',
      ok: Math.abs(audioLength - duration) < 0.1,
      detail: `${audioLength.toFixed(3)} s`,
    },
    {
      label: 'Frames match preview',
      ok: diffs.length > 0 && misplaced === 0 && worstDiff < 4,
      detail: `${diffs.length} compared, ${misplaced} of ${ordered} moving frames out of place, largest colour difference ${worstDiff.toFixed(2)} of 255`,
    },
  ];
  if (marks.length > 0) checks.push(...checkSync(marks, flashes, await findBeeps(blob)));
  return checks;
}

function checkSync(marks: number[], flashes: number[], beeps: number[]): CheckItem[] {
  const complete = flashes.length === marks.length && beeps.length === marks.length;
  const offsets = complete ? beeps.map((b, i) => (b - flashes[i]) * 1000) : [];
  const worst = Math.max(0, ...offsets.map(Math.abs));
  const drift = complete ? offsets[offsets.length - 1] - offsets[0] : 0;
  return [
    {
      label: 'Flashes on time',
      ok: flashes.length === marks.length && flashes.every((f, i) => Math.abs(f - marks[i]) < 0.5 / FPS),
      detail: `${flashes.length} of ${marks.length} found`,
    },
    {
      label: 'Beeps match flashes',
      ok: complete && worst < 1000 / FPS,
      detail: complete
        ? `largest gap ${worst.toFixed(1)} ms, drift first to last ${drift.toFixed(1)} ms`
        : `${beeps.length} of ${marks.length} beeps found`,
    },
  ];
}
