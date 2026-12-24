/** Hearing voices. One at a time, and never paid for twice. */
import { useEffect, useSyncExternalStore } from 'react';
import { hearVoice, listSamples } from '../api';
import type { AiChoice } from '../document/schema';
import { type SampleOf, sampleKey } from './samples';
import type { Price } from './types';

interface Heard { known: Set<string>; now: { key: string; state: 'waiting' | 'playing' } | null; /** Where on the page it was asked for, which is where the answer belongs. */ error: { place: string; text: string } | null; paid: { place: string } & Price | null }
let heard: Heard = { known: new Set(), now: null, error: null, paid: null };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const set = (change: Partial<Heard>) => { heard = { ...heard, ...change }; listeners.forEach((l) => l()); };

const sounds = new Map<string, string>();
const player = typeof Audio === 'undefined' ? null : new Audio();
let asked: AbortController | null = null;
let listed = false;

export function stopVoice(): void {
  asked?.abort();
  asked = null;
  player?.pause();
  if (heard.now) set({ now: null });
}

export async function playVoice(sample: SampleOf, choice: AiChoice, place: string): Promise<void> {
  const key = sampleKey(sample);
  stopVoice();
  const own = asked = new AbortController();
  try {
    if (!sounds.has(key)) {
      set({ now: { key, state: 'waiting' }, error: null, paid: null });
      const { type, data, usd, estimated } = await hearVoice(choice, sample.language, own.signal);
      sounds.set(key, `data:${type};base64,${data}`);
      set({ known: new Set([...heard.known, key]), ...(usd === 0 ? {} : { paid: { place, usd, ...(estimated ? { estimated } : {}) } }) });
    }
    if (own.signal.aborted || !player) return;
    set({ now: { key, state: 'playing' }, error: null });
    player.src = sounds.get(key)!;
    player.onended = () => { if (asked === own) stopVoice(); };
    await player.play();
  } catch (reason) {
    if (own.signal.aborted) return;
    set({ now: null, error: { place, text: reason instanceof Error ? reason.message : String(reason) } });
  }
}

export function useHeard(): Heard {
  useEffect(() => {
    if (listed) return;
    listed = true;
    listSamples().then((all) => set({ known: new Set([...heard.known, ...all.map(sampleKey)]) }), () => { listed = false; });
  }, []);
  return useSyncExternalStore(subscribe, () => heard);
}
