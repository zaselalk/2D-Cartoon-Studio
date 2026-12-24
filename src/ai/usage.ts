/** What AI requests cost, and adding them up. */
import type { ModelInfo, Price, UsageEntry, Used } from './types.ts';

const CHARACTERS_PER_TOKEN = 4;

/**
 * The service's own figure if it gave one, or else its list price. That is an estimate: it leaves out
 * discounts, such as for text the service still had from before, and allowances that cost nothing.
 */
export function priceOf(used: Used, model: Pick<ModelInfo, 'free' | 'rates'> | undefined): Price {
  if (used.usd !== undefined) return { usd: used.usd };
  if (model?.free) return { usd: 0 };
  const { rates = {} } = model ?? {};
  const times = (amount: number | undefined, rate: number | undefined) => (amount === undefined || rate === undefined ? null : amount * rate);
  const speech = times(used.seconds, rates.second);
  const read = times(used.input, rates.input);
  const written = times(used.output, rates.output);
  const usd = times(used.pictures, rates.picture)
    ?? (speech === null ? null : speech + (used.input ?? (used.characters ?? 0) / CHARACTERS_PER_TOKEN) * (rates.input ?? 0))
    ?? times(used.characters, rates.character)
    ?? (read === null || written === null ? null : read + written);
  return usd === null ? { usd } : { usd, estimated: true };
}

export interface Sum {
  requests: number;
  /** Dollars known, and how much of that is estimated. */
  usd: number;
  estimated: number;
  /** Requests whose price is not known. */
  unknown: number;
  input: number;
  output: number;
  pictures: number;
  seconds: number;
}

export function sumOf(entries: UsageEntry[]): Sum {
  const sum: Sum = { requests: entries.length, usd: 0, estimated: 0, unknown: 0, input: 0, output: 0, pictures: 0, seconds: 0 };
  for (const { usd, estimated, used } of entries) {
    if (usd === null) sum.unknown += 1;
    else {
      sum.usd += usd;
      if (estimated) sum.estimated += usd;
    }
    for (const key of ['input', 'output', 'pictures', 'seconds'] as const) sum[key] += used?.[key] ?? 0;
  }
  return sum;
}

export interface Group { key: string; label: string; sum: Sum }

/** Adds up entries that share a key, the costliest first. A group goes by the label of its latest entry. */
export function groupUsage(entries: UsageEntry[], by: (entry: UsageEntry) => { key: string; label: string }): Group[] {
  const groups = new Map<string, { label: string; at: string; entries: UsageEntry[] }>();
  for (const entry of entries) {
    const { key, label } = by(entry);
    const group = groups.get(key);
    if (!group) groups.set(key, { label, at: entry.at, entries: [entry] });
    else {
      group.entries.push(entry);
      if (entry.at > group.at) Object.assign(group, { label, at: entry.at });
    }
  }
  return [...groups].map(([key, { label, entries: own }]) => ({ key, label, sum: sumOf(own) }))
    .sort((a, b) => b.sum.usd - a.sum.usd || b.sum.requests - a.sum.requests || a.label.localeCompare(b.label));
}

export const PERIODS = { month: 'This month', days: 'Last 30 days', all: 'All time' } as const;
export type Period = keyof typeof PERIODS;

/** Goes by the calendar where the user is, not by the one the times are stored in. */
export function within(entries: UsageEntry[], period: Period, now = new Date()): UsageEntry[] {
  if (period === 'all') return entries;
  const from = period === 'month' ? new Date(now.getFullYear(), now.getMonth(), 1) : new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29);
  return entries.filter((e) => Date.parse(e.at) >= from.getTime());
}

/** Small amounts keep enough digits to be more than zero. */
export const exactDollars = (usd: number): string => `$${usd === 0 || usd >= 0.1 ? usd.toFixed(2) : usd >= 0.0001 ? usd.toFixed(4) : usd.toPrecision(1)}`;
