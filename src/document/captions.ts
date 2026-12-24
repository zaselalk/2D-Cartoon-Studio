/** The words of a line, a few at a time, for people who watch without sound. */
import { type PlacedClip, lineVersion } from './layout';
import type { CaptionLook, ClipOf, Project } from './schema';

export interface Caption {
  text: string;
  look: CaptionLook;
  /** Size while it arrives; 1 at rest. */
  pop: number;
}

const MOST_WORDS = 5;
/** Longer than this does not fit on two lines. Some scripts have broad letters, and those without spaces say more with each. */
const MOST_LETTERS = 26;
const MOST_BROAD = 18;
const MOST_DENSE = 13;
/** A break this short in a voice is between two sounds, not between two thoughts. */
const PAUSE = 0.09;
/** How far from where a break should be by its letters a pause may lie to be taken for it. */
const NEAR = 0.45;

const DENSE = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const BROAD = /[\p{Script=Tamil}\p{Script=Malayalam}\p{Script=Telugu}\p{Script=Kannada}]/u;
/** Marks above and below letters take no room of their own. */
const letters = (text: string) => [...text.replace(/\p{M}/gu, '')].length;
const ENDS = /[.!?…。！？।॥]["'”’)\]]*$/u;
const BREAKS = /[,;:–—、，；：.!?…。！？।॥]["'”’)\]]*$/u;

/** Words with the space that belongs after them, or whatever a script without spaces has in their place. */
function wordsOf(text: string): string[] {
  const plain = text.trim().replace(/\s+/g, ' ');
  if (!plain) return [];
  return plain.split(' ').flatMap((word, i, all) => {
    const space = i < all.length - 1 ? ' ' : '';
    if (!DENSE.test(word) || letters(word) <= 4) return [word + space];
    const parts: string[] = [];
    for (const { segment, isWordLike } of new Intl.Segmenter(undefined, { granularity: 'word' }).segment(word)) {
      if (isWordLike || parts.length === 0) parts.push(segment);
      else parts[parts.length - 1] += segment;
    }
    return parts.map((p, n) => (n === parts.length - 1 ? p + space : p));
  });
}

const room = (words: string[]) => {
  const text = words.join('').trim();
  const dense = DENSE.test(text);
  return letters(text) <= (dense ? MOST_DENSE : BROAD.test(text) ? MOST_BROAD : MOST_LETTERS) && (dense || words.length <= MOST_WORDS);
};

/** Splits words into groups of about the same length. */
function evenly(words: string[]): string[][] {
  for (let groups = 1; groups < words.length; groups += 1) {
    const result = Array.from({ length: groups }, (_, i) => words.slice(Math.round((i * words.length) / groups), Math.round(((i + 1) * words.length) / groups)));
    if (result.every(room)) return result;
  }
  return words.map((w) => [w]);
}

/** Three to five words at a time, ending where the sentence takes a breath if possible. */
export function splitCaption(text: string): string[] {
  const phrases: string[][] = [[]];
  for (const word of wordsOf(text)) {
    phrases.at(-1)!.push(word);
    if (BREAKS.test(word.trim())) phrases.push([]);
  }
  const joined: string[][] = [];
  for (const phrase of phrases.filter((x) => x.length > 0)) {
    const before = joined.at(-1);
    // One or two words alone would only flash by.
    if (before && (before.length < 3 || phrase.length < 3) && !ENDS.test(before.at(-1)!.trim()) && room([...before, ...phrase])) before.push(...phrase);
    else joined.push([...phrase]);
  }
  return joined.flatMap(evenly).map((words) => words.join('').trim());
}

type Version = ReturnType<typeof lineVersion>;
interface Part { text: string; start: number }

function timeParts({ text, take }: Version, duration: number): Part[] {
  const texts = splitCaption(text);
  const mouth = take?.mouth ?? [];
  const quiet = mouth.flatMap(({ t, shape }, i) => (shape === 'X' ? [{ from: t, to: mouth[i + 1]?.t ?? duration }] : []));
  const begins = quiet[0]?.from === 0 ? quiet[0].to : 0;
  const last = quiet.at(-1);
  const ends = last && last.to >= duration - 0.05 && last.from > begins ? last.from : duration;
  const pauses = quiet.filter((x) => x.from > begins && x.to < ends && x.to - x.from >= PAUSE);
  const spoken = Math.max(0.1, ends - begins - pauses.reduce((sum, x) => sum + x.to - x.from, 0));
  /** When a share of the words has been said, leaving out the pauses. */
  const when = (share: number) => {
    let t = begins + share * spoken;
    for (const x of pauses) if (t > x.from) t += x.to - x.from;
    return t;
  };
  const sizes = texts.map((x) => letters(x) + 2);
  const all = sizes.reduce((sum, x) => sum + x, 0);
  let said = 0;
  let from = 0;
  return texts.map((x, i) => {
    if (i > 0) {
      said += sizes[i - 1];
      const guess = when(said / all);
      const near = pauses.filter((q) => q.to > from + 0.2).map((q) => ({ to: q.to, off: guess < q.from ? q.from - guess : Math.max(0, guess - q.to) }))
        .filter((q) => q.off < (BREAKS.test(texts[i - 1]) ? 2 * NEAR : NEAR)).sort((a, b) => a.off - b.off)[0];
      from = Math.max(from, near?.to ?? guess);
    }
    return { text: x, start: from };
  });
}

/** Lines are never changed in place, so each one needs working out only once. */
const known = new WeakMap<Version, { duration: number; parts: Part[] }>();
export function captionParts(version: Version, duration: number): Part[] {
  const before = known.get(version);
  if (before?.duration === duration) return before.parts;
  const parts = timeParts(version, duration);
  known.set(version, { duration, parts });
  return parts;
}

const ARRIVES = 0.12;

/** What is said at a moment of a scene, as it is written under the picture. */
export function captionAt(project: Project, clips: PlacedClip[], t: number): Caption | null {
  const look = project.captions;
  if (!look || look === 'off') return null;
  const now = clips.findLast((c): c is PlacedClip<ClipOf<'dialogue'>> => c.clip.type === 'dialogue' && t >= c.start - 1e-6 && t < c.end - 1e-6);
  if (!now) return null;
  const part = captionParts(lineVersion(now.clip, project.activeLanguage), now.duration).findLast((x) => x.start <= t - now.start + 1e-6);
  if (!part) return null;
  const k = Math.min(1, Math.max(0, (t - now.start - part.start) / ARRIVES));
  return { text: part.text, look, pop: 0.86 + 0.14 * k * (2 - k) };
}
