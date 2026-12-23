import { uploadAsset } from '../api';
import type { Asset } from '../document/schema';
import { newId } from '../document/templates';
import { SAMPLE_RATE } from '../soundtrack';

export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp';
export const AUDIO_TYPES = 'audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/flac,.mp3,.wav,.ogg,.m4a,.flac';

/** Browsers and systems disagree on what to call these, so go by the extension. */
const AUDIO_BY_EXTENSION: Record<string, string> = {
  mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', mp4: 'audio/mp4', flac: 'audio/flac',
};

const label = (file: File) => file.name.replace(/\.[^.]+$/, '').slice(0, 200) || file.name.slice(0, 200);

export async function importImage(projectId: string, file: File): Promise<Asset> {
  let size: { width: number; height: number };
  try {
    const bitmap = await createImageBitmap(file);
    size = { width: bitmap.width, height: bitmap.height };
    bitmap.close();
  } catch {
    throw new Error(`"${file.name}" is not a picture this app can read. Use PNG, JPEG or WebP.`);
  }
  const stored = await uploadAsset(projectId, file, file.type);
  return { id: newId(), kind: 'image', file: stored.file, name: label(file), ...size };
}

export async function importAudio(projectId: string, file: File): Promise<Asset & { duration: number }> {
  const type = AUDIO_BY_EXTENSION[file.name.split('.').pop()?.toLowerCase() ?? ''];
  let duration: number;
  try {
    if (!type) throw new Error();
    ({ duration } = await new OfflineAudioContext(1, 1, SAMPLE_RATE).decodeAudioData(await file.arrayBuffer()));
  } catch {
    throw new Error(`"${file.name}" is not a sound this app can read. Use MP3, WAV, OGG, M4A or FLAC.`);
  }
  const stored = await uploadAsset(projectId, file, type);
  return { id: newId(), kind: 'audio', file: stored.file, name: label(file), duration };
}
