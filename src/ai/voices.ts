/** What is known about voices, and which of them suits whom. Plain rules, so it costs nothing and can say why. */
import { languageName } from './languages.ts';
import type { Sounds } from '../document/schema.ts';
import type { VoiceInfo } from './types';

export type Gender = 'female' | 'male';
export interface Speaking { id: string; about?: string; sounds?: Sounds }
export interface VoiceIdea { voice: VoiceInfo; /** What the facts about the voice do not say by themselves. */ why: string }

export const GENDERS = { female: 'Female', male: 'Male' } as const;
const base = (code: string) => code.toLowerCase().split('-')[0];

/** Whether it is made for a language, or for any. */
export const suitsLanguage = (v: VoiceInfo, language: string) => v.language === undefined || base(v.language) === base(language);

/** What there is to say about a voice, in a few words. */
export const voiceFacts = (v: VoiceInfo, others: string[] = []): string =>
  [v.gender ? GENDERS[v.gender] : 'Not known if female or male', v.note, v.accent, v.language && languageName(v.language), ...others].filter(Boolean).join(' · ');

/** Words for much the same way of speaking. The first of each names it. */
const TONES = [
  ['calm', 'gentle', 'soft', 'soothing', 'quiet', 'breathy', 'patient', 'smooth', 'mellow', 'relaxed', 'peaceful', 'shy'],
  ['warm', 'kind', 'friendly', 'caring', 'loving', 'gentle', 'motherly', 'fatherly', 'comforting', 'grandmother', 'grandma', 'grandfather', 'grandpa'],
  ['lively', 'bright', 'upbeat', 'excitable', 'excited', 'energetic', 'cheerful', 'happy', 'playful', 'funny', 'enthusiastic', 'bubbly', 'curious'],
  ['firm', 'serious', 'stern', 'strict', 'commanding', 'strong', 'confident', 'forward', 'proud', 'bold', 'king', 'queen', 'boss', 'royal'],
  ['clear', 'informative', 'knowledgeable', 'even', 'wise', 'clever', 'expert', 'teacher', 'doctor', 'professor', 'scientist', 'explains', 'narrator', 'steady'],
  ['gravelly', 'rough', 'deep', 'gruff', 'grumpy', 'hoarse', 'mature', 'old', 'elderly', 'villain'],
  ['young', 'youthful', 'child', 'kid', 'boy', 'girl', 'little', 'teen', 'teenager'],
  ['casual', 'easy-going', 'breezy', 'chatty', 'laid-back', 'friendly', 'relaxed'],
];
const wordsOf = (text: string) => new Set(text.toLowerCase().match(/[\p{L}-]+/gu) ?? []);

/** How well what a voice is like answers how someone should sound, with the words that agree. */
function match(voice: string, wished: Set<string>): { points: number; by: [string, string] | null } {
  let points = 0;
  let by: [string, string] | null = null;
  for (const word of wordsOf(voice)) {
    if (wished.has(word)) { points += 3; by = [word, word]; continue; }
    const near = TONES.filter((t) => t.includes(word)).flatMap((t) => t.filter((x) => wished.has(x)));
    if (near.length === 0) continue;
    points += Math.min(2, near.length);
    by ??= [word, near[0]];
  }
  return { points, by };
}

/** A different voice for each speaker, as long as there are enough. Those who say most about how they sound choose first. */
export function suggestVoices(speakers: Speaking[], voices: VoiceInfo[], language: string): Map<string, VoiceIdea> {
  const own = voices.filter((v) => suitsLanguage(v, language));
  const usable = own.length ? own : voices;
  const taken = new Set<string>();
  const ideas = new Map<string, VoiceIdea>();
  if (usable.length === 0) return ideas;
  const order = speakers.toSorted((a, b) => Number(!!b.sounds?.gender) - Number(!!a.sounds?.gender));
  for (const { id, about = '', sounds = {} } of order) {
    const asked = wordsOf(sounds.tone ?? '');
    const told = wordsOf(about);
    const judged = usable.map((voice) => {
      const [first, second] = [match(voice.note ?? '', asked), match(voice.note ?? '', told)];
      const gender = !sounds.gender ? 0 : voice.gender === sounds.gender ? 20 : voice.gender ? -40 : 0;
      return { voice, by: first.by ?? second.by, points: first.points * 2 + second.points + gender - (taken.has(voice.id) ? 60 : 0) };
    });
    const { voice, by } = judged.reduce((best, x) => (x.points > best.points ? x : best));
    const reasons = [
      by && `suits “${by[1]}”`,
      !taken.has(voice.id) && speakers.length > 1 && 'nobody else has it',
    ].filter((x): x is string => !!x);
    taken.add(voice.id);
    const why = reasons.join(', ') || (sounds.gender && voice.gender === sounds.gender ? 'as asked' : 'nothing says which would suit better');
    ideas.set(id, { voice, why: `${why[0].toUpperCase()}${why.slice(1)}` });
  }
  return ideas;
}
