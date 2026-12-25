/**
 * Picks a model for each job by plain rules, without asking any AI. Models that
 * cannot do the job are left out. What is not known about a model is said, and
 * never counted in its favour.
 */
import { type AiChoice, type AiJob, JOB_KINDS } from '../document/schema';
import { languageName } from './languages';
import type { Needs } from './needs';
import { isLimited } from './progress';
import type { ConnectionInfo, ModelInfo, Scores } from './types';

export const AIMS = { value: 'Good value', quality: 'Best quality', cost: 'Lowest cost' } as const;
export type Aim = keyof typeof AIMS;

export interface Offer {
  connection: ConnectionInfo;
  model: ModelInfo;
  /** What one request for a job came to before, in dollars. */
  usual?: Partial<Record<AiJob, number>>;
  /** How many seconds it took before. */
  took?: Partial<Record<AiJob, number>>;
}
export interface Suggestion {
  choice: AiChoice;
  /** Reasons for it, and things to be aware of. */
  why: string[];
  beware: string[];
  /** Estimated dollars for this cartoon. Null when the price is not known. */
  usd: number | null;
  /** Costs nothing however much it is used, unlike a job with nothing to do yet. */
  free: boolean;
}

interface Measure { key: keyof Scores; what: string; by: string; /** Lowest score that still counts as nearly as good as the best, and as good enough. */ near: (best: number) => number; enough: (best: number) => number }
const index = { near: (best: number) => best * 0.85, enough: (best: number) => best * 0.5 };
/** In an Elo rating, 100 points mean winning about two comparisons out of three. */
const elo = { near: (best: number) => best - 100, enough: (best: number) => best - 300 };
const thinking: Measure = { key: 'thinking', what: 'for thinking', by: 'Artificial Analysis', ...index };
const picture: Measure = { key: 'picture', what: 'for pictures', by: 'Design Arena', ...elo };
const MEASURES: Record<AiJob, Measure> = {
  researcher: thinking, writer: thinking, director: thinking, translator: thinking, background: picture, illustrator: picture,
  voice: { key: 'voice', what: 'for voices', by: 'Design Arena', ...elo },
  drawer: { key: 'svg', what: 'for drawing with shapes', by: 'Design Arena', ...elo },
};

export const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
export const list = (words: string[]) => (words.length < 2 ? words.join('') : `${words.slice(0, -1).join(', ')} and ${words.at(-1)}`);
/** Services write some languages by an older or broader code. */
const SAME: Record<string, string> = { no: 'nb', fil: 'tl', iw: 'he', in: 'id' };
const plainCode = (code: string) => { const base = code.toLowerCase().split('-')[0]; return SAME[base] ?? base; };

/** Whether a voice model can speak a language. Undefined when its languages are not known. */
export const speaks = (m: ModelInfo, language: string): boolean | undefined => m.languages?.some((x) => plainCode(x) === plainCode(language));

const DAY = 86_400_000;
/** The longest request the studio sends, with room for the answer. */
const ROOM = 32_000;

interface Fit { cannot: string[]; beware: string[]; good: string[]; /** Wishes it is known to meet; more is better. */ wishes: number }

/** How a model suits a job in this cartoon. */
export function fitOf(job: AiJob, needs: Needs, m: ModelInfo, today = Date.now()): Fit {
  const fit: Fit = { cannot: [], beware: [], good: [], wishes: 0 };
  const wish = (met: boolean | undefined, good: string, otherwise: string) => {
    if (met) { fit.wishes += 1; fit.good.push(good); } else fit.beware.push(otherwise);
  };
  if (m.ends && Date.parse(m.ends) < today + 30 * DAY) fit.cannot.push(`It is being withdrawn on ${m.ends.slice(0, 10)}.`);
  if (m.free && isLimited(m.id)) fit.beware.push('Free models have daily limits.');
  if (m.paidOnly) fit.beware.push('Does not work on a free Google account; billing has to be on.');

  if (JOB_KINDS[job] === 'text') {
    if (m.structured === false) fit.cannot.push('It cannot be held to the form the studio needs.');
    if (m.context !== undefined && m.context < ROOM) fit.cannot.push('It cannot take in enough text at once.');
    if (job === 'researcher') wish(m.search, 'Can search the web', 'The studio cannot search the web with it, so facts come only from your notes.');
    const foreign = needs.languages.slice(1).filter((l) => plainCode(l) !== 'en');
    if (job === 'translator' && foreign.length) fit.beware.push(`How well it writes ${list(foreign.map(languageName))} is not known, so check a few lines.`);
  }
  if (job === 'voice') {
    const missing = m.languages && needs.languages.filter((l) => !speaks(m, l));
    const names = list(needs.languages.map(languageName));
    if (missing?.length) fit.cannot.push(`${list(missing.map(languageName))} is not among its languages.`);
    else if (needs.languages.some((l) => plainCode(l) !== 'en')) wish(!!missing, `Speaks ${names}`, `Its languages are not listed, so try a line in ${names} first.`);
    if (m.voices && m.voices.length < needs.speakers) fit.cannot.push(`It has only ${plural(m.voices.length, 'voice')} for ${plural(needs.speakers, 'speaker')}.`);
    else wish(!!m.voices, `Has ${plural(m.voices?.length ?? 0, 'voice')}`, 'Its voices are not listed, so you have to type the name of one.');
  }
  if (job === 'background') {
    if (m.shapes && !m.shapes.includes(needs.shape)) fit.cannot.push(`It cannot make ${needs.shape} pictures.`);
    if (needs.places > 1) wish(!!m.references, 'Can match one painting to another', 'It is not known to match one painting to another, so places may differ in style.');
  }
  if (job === 'illustrator') {
    if (m.shapes && !m.shapes.includes('1:1')) fit.cannot.push('It cannot make square pictures, which things need.');
    wish(m.transparent, 'Can leave the background see-through', m.transparent === false
      ? 'It cannot leave the background see-through, so the studio cuts things out.' : 'It is not known whether it can leave the background see-through.');
  }
  return fit;
}

// --- Cost --------------------------------------------------------------------

/** Tokens a model may spend thinking before it answers. Real use varies a lot, so costs are only ever "about". */
const THINKING = 3000;
/** Planning where everything goes takes more of it than writing does, and drawing with numbers most of all. */
const HARDER: Partial<Record<AiJob, number>> = { director: 4000, drawer: 8000 };

/** Text read and written for one whole cartoon, in tokens. */
function textFor(job: AiJob, n: Needs): { requests: number; read: number; written: number } | null {
  const words = n.letters / 4;
  switch (job) {
    // Not counting what the service asks for the searches themselves.
    case 'researcher': return { requests: n.real ? 2 : 0, read: 8000, written: 1500 };
    case 'writer': return { requests: 1, read: 1500, written: 1000 + words * 1.5 };
    case 'director': return { requests: 1, read: 2500 + words, written: 400 * n.scenes + 150 * n.lines };
    // Scripts such as Sinhala and Tamil take several tokens a word.
    case 'translator': return { requests: n.languages.length - 1, read: 500 + words * 2, written: words * 4 };
    case 'drawer': return { requests: n.drawn + (n.twice ?? 0), read: 1200, written: 2500 };
    default: return null;
  }
}

/** `usual` is what one request came to before, which tells more than any list of prices. */
export function costOf(job: AiJob, n: Needs, m: ModelInfo, usual?: number): number | null {
  if (m.free) return 0;
  const r = m.rates ?? {};
  const text = textFor(job, n);
  if (usual !== undefined && job !== 'voice') return usual * (text ? text.requests : job === 'background' ? n.places : n.painted);
  if (text) return r.input === undefined || r.output === undefined ? null : text.requests * (text.read * r.input + (text.written + (HARDER[job] ?? THINKING)) * r.output);
  if (job === 'voice') {
    const each = r.second !== undefined ? n.spoken * r.second + (n.letters / 4) * (r.input ?? 0) : r.character !== undefined ? n.letters * r.character : null;
    return each === null ? null : each * n.languages.length;
  }
  return r.picture === undefined ? null : r.picture * (job === 'background' ? n.places : n.painted);
}
/** The same for one of whatever is needed, so that models can be compared when nothing is needed yet. */
export const unitCost = (job: AiJob, n: Needs, { model, usual }: Offer) => costOf(job, {
  ...n, languages: [n.languages[0], n.languages[1] ?? 'en'], letters: Math.max(400, n.letters), spoken: Math.max(30, n.spoken), real: true, places: 1, painted: 1, drawn: 1, twice: 0,
}, model, usual?.[job]);

// --- Ranking -----------------------------------------------------------------

export interface Candidate {
  offer: Offer;
  /** Estimated dollars for one of whatever the job makes. */
  usd: number | null;
  level: 'best' | 'fair' | 'unrated' | 'weak';
  cannot: string[];
  beware: string[];
}
const LEVELS: Candidate['level'][] = ['best', 'fair', 'unrated', 'weak'];

/** Every real model for a job, the most promising first. Those that cannot do it come last, with the reason. */
export function rank(job: AiJob, needs: Needs, offers: Offer[]): Candidate[] {
  const { key, near, enough } = MEASURES[job];
  const judged = offers.filter((o) => !o.connection.builtIn).map((offer) => ({ offer, usd: unitCost(job, needs, offer), ...fitOf(job, needs, offer.model) }));
  const scoreOf = (x: { offer: Offer }) => x.offer.model.scores?.[key];
  const best = Math.max(...judged.filter((x) => x.cannot.length === 0).map((x) => scoreOf(x) ?? -Infinity));
  return judged.map(({ offer, usd, cannot, beware }): Candidate => {
    const score = scoreOf({ offer });
    return { offer, usd, cannot, beware, level: score === undefined ? 'unrated' : score >= near(best) ? 'best' : score >= enough(best) ? 'fair' : 'weak' };
  }).sort((a, b) => Math.min(1, a.cannot.length) - Math.min(1, b.cannot.length) || LEVELS.indexOf(a.level) - LEVELS.indexOf(b.level)
    || (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0) || (a.usd ?? Infinity) - (b.usd ?? Infinity) || a.offer.model.name.localeCompare(b.offer.model.name));
}

export interface Stars { /** Out of five, or null when nobody has tested it. */ stars: number | null; /** What the number says and where it comes from. */ why: string }

/** Test results as one number, so that models can be told apart at a glance. Five is the best of the user's own models that can do the job. */
export function starsOf(job: AiJob, needs: Needs, offers: Offer[], model: ModelInfo): Stars {
  const { key, what, by, near, enough } = MEASURES[job];
  const score = model.scores?.[key];
  if (score === undefined) return { stars: null, why: `Nobody has published test results ${what} for this model, so try it first.` };
  const others = offers.filter((o) => !o.connection.builtIn && fitOf(job, needs, o.model).cannot.length === 0).flatMap((o) => o.model.scores?.[key] ?? []);
  const best = Math.max(score, ...others);
  const [four, three] = [near(best), enough(best)];
  const stars = score >= four ? 5 - (best - score) / Math.max(1e-9, best - four) : score >= three ? 4 - (four - score) / (four - three) : Math.max(1, 3 - (three - score) / (four - three));
  return { stars: Math.round(stars * 10) / 10, why: `Scores ${score} ${what} (${by}). Five stars is the best of your models that can do this, which has ${best}.` };
}

/** The part of a warning that fits beside a model. */
export const inShort = (text: string) => text.split(/, so |, which |; |: |, and /)[0].replace(/\.$/, '');

/** What test results say about a model, in a few words. */
export function skillOf(job: AiJob, { level, offer }: Candidate): string {
  const { key, what } = MEASURES[job];
  const score = offer.model.scores?.[key];
  return level === 'unrated' ? 'not rated' : `${{ best: 'among your best', fair: 'fair', weak: 'weak' }[level]} ${what} (${score})`;
}

// --- Suggestion --------------------------------------------------------------

/** Whether the cartoon has any work for this job yet. */
export const isNeeded = (job: AiJob, n: Needs): boolean => ({
  researcher: !!n.real, writer: true, director: true, translator: n.languages.length > 1, voice: true, background: true, drawer: n.things + n.drawn > 0, illustrator: n.painted > 0,
})[job];

/** The best offer for a job, or in words why there is none. */
export function suggest(job: AiJob, needs: Needs, offers: Offer[], aim: Aim): Suggestion | string {
  const real = offers.filter((o) => !o.connection.builtIn);
  const kind = { text: 'write text', speech: 'speak', image: 'make pictures' }[JOB_KINDS[job]];
  if (real.length === 0) return `None of your services lists a model that can ${kind}.`;
  const judged = real.map((offer) => ({ offer, fit: fitOf(job, needs, offer.model), cost: unitCost(job, needs, offer) }));
  const able = judged.filter((x) => x.fit.cannot.length === 0);
  if (able.length === 0) {
    const reasons = [...new Set(judged.flatMap((x) => x.fit.cannot))];
    return `No model from your services can do this. ${reasons.length === 1 ? reasons[0] : 'Each lacks something the cartoon needs.'}`;
  }
  const { key, what, by, near, enough } = MEASURES[job];
  const scoreOf = (x: (typeof able)[number]) => x.offer.model.scores?.[key];
  const wishes = Math.max(...able.map((x) => x.fit.wishes));
  const fitting = able.filter((x) => x.fit.wishes === wishes);
  // A tested model that meets fewer wishes is still a safer pick than one nobody has tested.
  const rated = [fitting, able].map((pool) => pool.filter((x) => scoreOf(x) !== undefined)).find((pool) => pool.length > 0);

  const price = (x: (typeof able)[number]) => x.cost ?? Infinity;
  const byPrice = (a: (typeof able)[number], b: (typeof able)[number]) => (price(a) === price(b) ? (scoreOf(b) ?? 0) - (scoreOf(a) ?? 0) : price(a) - price(b));
  const byScore = (a: (typeof able)[number], b: (typeof able)[number]) => (scoreOf(b)! - scoreOf(a)! || byPrice(a, b));
  let pick: (typeof able)[number];
  const why: string[] = [];
  const beware: string[] = [];
  if (rated) {
    const best = Math.max(...rated.map((x) => scoreOf(x)!));
    pick = aim === 'quality' ? rated.toSorted(byScore)[0]
      : rated.filter((x) => scoreOf(x)! >= (aim === 'value' ? near : enough)(best)).sort(byPrice)[0];
    const score = scoreOf(pick)!;
    why.push(score === best ? `Best score ${what} of your models that can do this: ${score} (${by})` : `Scores ${score} ${what}; your best model that can do this has ${best} (${by})`);
    if (aim !== 'quality' && score !== best && pick.cost !== null) why.push(aim === 'value' ? 'Cheapest of those that are nearly as good as the best' : 'Cheapest of those that are good enough');
  } else {
    const priced = fitting.filter((x) => x.cost !== null).sort(byPrice);
    if (priced.length === 0) return 'Nothing is known about the quality or price of your models for this job. Choose one and try it.';
    [pick] = priced;
    why.push('The cheapest one that can do the job');
    beware.push('Not rated: no test results are known, so try it first.');
  }
  const { connection, model, usual } = pick.offer;
  const voice = job === 'voice' ? model.voices?.[0]?.id : undefined;
  return {
    choice: { connection: connection.id, model: model.id, ...(voice ? { voice } : {}) },
    why: [...why, ...pick.fit.good],
    beware: [...beware, ...pick.fit.beware],
    usd: costOf(job, needs, model, usual?.[job]),
    free: !!model.free,
  };
}

export const inDollars = (usd: number): string => (usd === 0 ? 'free' : usd < 0.01 ? 'less than $0.01' : `about $${usd.toFixed(2)}`);
