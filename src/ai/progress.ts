/** Saying how an answer that is still being written is coming along. */
import type { AiJob } from '../document/schema';
import type { Progress } from './types';

/** Work that is under way: when it was sent, in milliseconds since 1970, and what has come so far. */
export interface Live { since: number; /** When the first of it came. */ first: number; progress: Progress }

export const heard = (before: Live | undefined, since: number, progress: Progress, now = Date.now()): Live =>
  // A corrected answer starts counting anew.
  ({ since, first: before && !!before.progress.again === !!progress.again ? before.first : now, progress });

/** Such as "2 min 30 s". Without seconds from an hour on, or when they are said not to matter. */
export const inTime = (seconds: number, rough = false): string => {
  const whole = rough ? Math.ceil(seconds / 60) * 60 : Math.floor(seconds);
  const [h, m, s] = [Math.floor(whole / 3600), Math.floor(whole / 60) % 60, whole % 60];
  return [h > 0 && `${h} h`, m > 0 && `${m} min`, h === 0 && (s > 0 || m === 0) && `${s} s`].filter(Boolean).join(' ');
};

/** The time of day here, such as "05:30". */
export const clock = (at: number): string => new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

/** Whether requests to a model count towards the free ones a service allows. Other models that cost nothing do not. */
export const isLimited = (model: string): boolean => model.endsWith(':free') || model === 'openrouter/free';

/** Two figures are as many as a rough count deserves. */
const roughly = (n: number) => { const unit = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(1, n))) - 1); return (Math.round(n / unit) * unit).toLocaleString('en'); };

export function sayProgress({ thinking, tokens, again }: Progress): string {
  const doing = again ? 'Correcting its answer' : thinking ? 'Thinking' : 'Writing';
  return tokens >= 10 ? `${doing}, about ${roughly(tokens)} tokens so far` : doing;
}

/** What a whole answer usually takes, thinking included, going by scripts, storyboards and drawings made so far. */
const WHOLE: Partial<Record<AiJob, number>> = { writer: 9000, director: 9000, drawer: 10_000 };
/** The part of it that is left when a model is told to think less. */
const LESS = 0.4;
export const SLOW_SECONDS = 180;

const minutes = (seconds: number) => `${Math.max(1, Math.round(seconds / 60))} minutes`;

/** A warning once it is clear that a model writes slowly, or nothing. */
export function slowNote(job: AiJob | undefined, less: boolean, { first, progress }: Live, now = Date.now()): string {
  const whole = job && WHOLE[job];
  const seconds = (now - first) / 1000;
  // At the start the speed says little.
  if (!whole || progress.again || seconds < 20 || progress.tokens < 50) return '';
  const all = whole * (less ? LESS : 1);
  // Past the usual length, nobody knows how much is still to come.
  if (progress.tokens > all * 1.2 && seconds >= SLOW_SECONDS) return 'This is taking longer than usual, and nobody can say how much longer. You can wait, or cancel and pick another model.';
  const total = (all / progress.tokens) * seconds;
  if (progress.tokens > all * 0.8 || total < SLOW_SECONDS) return '';
  return `This model is slow. At this speed it takes about ${minutes(total)} in all.`;
}

/** The same before asking, going by how long a model took earlier. */
export const slowBefore = (seconds: number | undefined): string => (seconds !== undefined && seconds >= SLOW_SECONDS ? `Slow: it took about ${minutes(seconds)} before` : '');
