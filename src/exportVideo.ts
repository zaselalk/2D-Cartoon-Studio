import {
  AudioBufferSource,
  BufferTarget,
  canEncodeAudio,
  canEncodeVideo,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  Quality,
} from 'mediabunny';
import { FPS, layoutProject } from './document/layout';
import type { Project } from './document/schema';
import { formatOf } from './project';
import { mixSoundtrack, SAMPLE_RATE } from './soundtrack';
import { Stage } from './stage';

export interface ExportResult {
  blob: Blob;
  seconds: number;
}

export async function exportVideo(
  project: Project, onProgress: (fraction: number) => void, signal?: AbortSignal,
): Promise<ExportResult> {
  const { width, height } = formatOf(project);
  const { frameCount } = layoutProject(project);
  const quality = new Quality('high');
  const [video, audio] = await Promise.all([
    canEncodeVideo('avc', { width, height, frameRate: FPS, quality }),
    canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: SAMPLE_RATE, quality }),
  ]);
  if (!video) throw new Error(`This browser cannot encode ${width}×${height} H.264 video. Try a lower resolution.`);
  if (!audio) throw new Error('This browser cannot encode AAC audio.');

  const startedAt = performance.now();
  const soundtrack = await mixSoundtrack(project);
  const stage = await Stage.forProject(project);
  const target = new BufferTarget();
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target });
  try {
    const videoSource = new CanvasSource(stage.canvas, { codec: 'avc', quality });
    const audioSource = new AudioBufferSource({ codec: 'aac', quality });
    output.addVideoTrack(videoSource, { frameRate: FPS });
    output.addAudioTrack(audioSource);
    await output.start();

    await audioSource.add(soundtrack);
    audioSource.close();
    for (let frame = 0; frame < frameCount; frame += 1) {
      signal?.throwIfAborted();
      stage.render(frame / FPS);
      await videoSource.add(frame / FPS, 1 / FPS);
      onProgress((frame + 1) / frameCount);
    }
    videoSource.close();
    await output.finalize();
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel();
    throw error;
  } finally {
    stage.destroy();
  }
  return {
    blob: new Blob([target.buffer!], { type: 'video/mp4' }),
    seconds: (performance.now() - startedAt) / 1000,
  };
}
