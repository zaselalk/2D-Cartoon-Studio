/**
 * What Google says about its models only in its documentation, not in the list its
 * service returns. Prices and abilities are from aistudio.google.com/docs, and the scores are
 * the ones OpenRouter publishes from Artificial Analysis and Design Arena.
 *
 * Checked on 24 December 2026. A model missing here is shown as not known.
 */
import type { ModelInfo, Rates } from '../../src/ai/types.ts';

type Known = Pick<ModelInfo, 'scores' | 'languages' | 'transparent' | 'paidOnly' | 'thinksLess'> & {
  rates: Rates;
  /** Announced price changes, with the day they start. */
  later?: { from: string; rates: Rates };
};

const perMillion = (input: number, output: number): Rates => ({ input: input / 1e6, output: output / 1e6 });
/** How Google counts a second of speech. */
export const TOKENS_PER_SECOND = 25;
const speech = (input: number, output: number): Rates => ({ input: input / 1e6, second: (output / 1e6) * TOKENS_PER_SECOND });

/** Of the languages the studio offers, those Google lists for its smaller voice model and for the larger one. */
const LITE = ['en', 'ar', 'bn', 'cs', 'da', 'de', 'el', 'es', 'fr', 'he', 'hi', 'hu', 'id', 'it', 'ja', 'ko', 'ms', 'nb', 'nl', 'pl', 'pt', 'ro', 'ru', 'si', 'ta', 'te', 'tl', 'tr', 'vi', 'zh'];
const FULL = [...LITE, 'fi', 'sv', 'th'];

const GOOGLE: Record<string, Known> = {
  'gemini-4-carbon': { rates: perMillion(4, 20), scores: { thinking: 55, svg: 1448 }, paidOnly: true, thinksLess: 'low' },
  'gemini-4-neon': { rates: perMillion(3, 15), scores: { thinking: 59, svg: 1389 }, paidOnly: true, thinksLess: 'low' },
  'gemini-helium': { rates: perMillion(1.5, 7.5), scores: { thinking: 55 }, thinksLess: 'low' },
  'gemini-4-hydrogen': { rates: perMillion(1.5, 7.5), scores: { thinking: 50, svg: 1372 }, thinksLess: 'low' },
  'gemini-3.8-flash': { rates: perMillion(0.75, 3.75), later: { from: '2027-01-01', rates: perMillion(1.5, 7.5) }, scores: { svg: 1335 }, thinksLess: 'low' },
  'gemini-3.6-flash': { rates: perMillion(0.75, 3.75), later: { from: '2027-01-01', rates: perMillion(1.5, 7.5) }, thinksLess: 'low' },
  'gemini-3.5-flash-lite': { rates: perMillion(0.3, 2.5) },
  'gemini-3.1-flash-lite': { rates: perMillion(0.25, 1.5) },
  'gemini-3-flash-preview': { rates: perMillion(0.5, 3), thinksLess: 'low' },
  'gemini-2.5-flash-lite': { rates: perMillion(0.1, 0.4) },
  'gemini-3.1-pro-preview': { rates: perMillion(2, 12), scores: { svg: 1327 }, paidOnly: true, thinksLess: 'low' },

  'gemini-3.8-flash-tts': { rates: speech(0.5, 9), later: { from: '2027-01-01', rates: speech(1, 18) }, scores: { voice: 1289 }, languages: FULL },
  'gemini-3.8-flash-lite-tts': { rates: speech(0.5, 6), later: { from: '2027-01-01', rates: speech(1, 12) }, languages: LITE },
  'gemini-3.1-flash-tts-preview': { rates: speech(1, 20) },
  'gemini-2.5-flash-preview-tts': { rates: speech(0.5, 10) },
  'gemini-2.5-pro-preview-tts': { rates: speech(1, 20), paidOnly: true },

  // Per picture at the usual 1K size.
  'gemini-nano-banana-3': { rates: { picture: 0.0336 }, scores: { picture: 1372 }, transparent: true, paidOnly: true },
  'gemini-nano-banana-2.1': { rates: { picture: 0.0336 }, transparent: false, paidOnly: true },
  'gemini-3.1-flash-lite-image': { rates: { picture: 0.0336 }, transparent: false, paidOnly: true },
  'gemini-3.1-flash-image': { rates: { picture: 0.067 }, transparent: false, paidOnly: true },
  'gemini-3-pro-image': { rates: { picture: 0.134 }, transparent: false, paidOnly: true },
  'gemini-2.5-flash-image': { rates: { picture: 0.039 }, transparent: false, paidOnly: true },
};

export function knownGoogle(model: string, today = new Date()): Partial<ModelInfo> {
  const found = Object.hasOwn(GOOGLE, model) ? GOOGLE[model] : undefined;
  if (!found) return {};
  const { later, rates, ...rest } = found;
  return { ...rest, rates: later && today.toISOString() >= later.from ? later.rates : rates };
}
