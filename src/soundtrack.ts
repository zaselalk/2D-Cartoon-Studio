import { assetUrl } from './api';
import { layoutProject, lineVersion } from './document/layout';
import type { Asset, Project } from './document/schema';
import { SYNC_LENGTH, syncTimes } from './evaluate';

export const SAMPLE_RATE = 48000;

/** Quiet plucked tune, plus a loud 1 kHz beep at every sync mark. */
function makeSyncSound(duration: number): AudioBuffer {
  const length = Math.round(SAMPLE_RATE * duration);
  const buffer = new AudioBuffer({ length, numberOfChannels: 2, sampleRate: SAMPLE_RATE });
  const data = new Float32Array(length);

  const notes = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23];
  const noteLength = 0.25;
  for (let n = 0; n * noteLength < duration; n += 1) {
    const start = Math.round(n * noteLength * SAMPLE_RATE);
    const freq = notes[Math.floor(n / 2) % notes.length] / (n % 2 ? 1 : 2);
    for (let i = 0; i < noteLength * SAMPLE_RATE && start + i < length; i += 1) {
      const s = i / SAMPLE_RATE;
      const envelope = Math.min(1, s / 0.005) * Math.exp(-s * 9) * Math.min(1, (noteLength - s) / 0.01);
      data[start + i] += Math.sin(2 * Math.PI * freq * s) * envelope * 0.09;
    }
  }

  const beepSamples = Math.round(SYNC_LENGTH * SAMPLE_RATE);
  for (const time of syncTimes(duration)) {
    const start = Math.round(time * SAMPLE_RATE);
    for (let i = 0; i < beepSamples; i += 1) {
      const s = i / SAMPLE_RATE;
      const envelope = Math.min(1, s / 0.001, (SYNC_LENGTH - s) / 0.005);
      data[start + i] += Math.sin(2 * Math.PI * 1000 * s) * envelope * 0.5;
    }
  }
  buffer.copyToChannel(data, 0);
  buffer.copyToChannel(data, 1);
  return buffer;
}

/** Decoded recordings, kept because editing remixes the same files again and again. */
const decoded = new Map<string, Promise<AudioBuffer>>();

function loadSound(project: Project, asset: Asset): Promise<AudioBuffer> {
  const url = assetUrl(project.id, asset);
  let sound = decoded.get(url);
  if (!sound) {
    sound = (async () => {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`Could not load the sound "${asset.name}".`);
      return new OfflineAudioContext(2, 1, SAMPLE_RATE).decodeAudioData(await response.arrayBuffer());
    })();
    sound.catch(() => decoded.delete(url));
    decoded.set(url, sound);
  }
  return sound;
}

async function mix(project: Project): Promise<AudioBuffer> {
  const { scenes, duration } = layoutProject(project);
  const context = new OfflineAudioContext(2, Math.round(duration * SAMPLE_RATE), SAMPLE_RATE);
  const add = (buffer: AudioBuffer, start: number, end: number, volume: number, loop = false) => {
    if (start >= duration) return;
    const gain = new GainNode(context, { gain: volume });
    const source = new AudioBufferSourceNode(context, { buffer, loop });
    source.connect(gain).connect(context.destination);
    source.start(start);
    source.stop(Math.min(end, duration));
  };
  const asset = (id: string) => {
    const found = project.assets.find((a) => a.id === id);
    if (!found) throw new Error('The project uses a sound that is no longer in it.');
    return found;
  };

  await Promise.all(scenes.flatMap(({ clips, start: sceneStart, duration: sceneLength }) => clips.map(async (placed) => {
    const { clip } = placed;
    const start = sceneStart + placed.start;
    // Nothing carries on past the scene it belongs to.
    const end = sceneStart + Math.min(placed.end, sceneLength);
    if (end <= start) return;
    if (clip.type === 'sound') {
      add(await loadSound(project, asset(clip.assetId)), start, end, clip.volume);
    } else if (clip.type === 'dialogue') {
      const { take } = lineVersion(clip, project.activeLanguage);
      if (take) add(await loadSound(project, asset(take.assetId)), start, end, 1);
    }
  })));
  if (project.music) add(await loadSound(project, asset(project.music.assetId)), 0, duration, project.music.volume, true);
  if (project.syncTest) add(makeSyncSound(duration), 0, duration, 1);
  return context.startRendering();
}

const mixes = new WeakMap<Project, Promise<AudioBuffer>>();

/** The finished soundtrack: voices, sounds and music, exactly as long as the cartoon. */
export function mixSoundtrack(project: Project): Promise<AudioBuffer> {
  let result = mixes.get(project);
  if (!result) {
    result = mix(project);
    result.catch(() => mixes.delete(project));
    mixes.set(project, result);
  }
  return result;
}
