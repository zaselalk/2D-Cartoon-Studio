/** Keeps requests to free models within what a service allows, so that none is sent only to be refused. */
import { setTimeout as sleep } from 'node:timers/promises';
import type { FreeLeft } from '../src/ai/types.ts';
import { clock, inTime } from '../src/ai/progress.ts';
import { HttpError, ProviderError } from './errors.ts';
import type { Connection, ProviderAdapter } from './providers/types.ts';

const FRESH_MS = 30_000;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
/** The service's clock and this one may differ a little. */
const MARGIN_MS = 1000;

type Counts = Pick<FreeLeft, 'used' | 'limit' | 'remaining'>;
interface Known { at: number; counts: Promise<Counts> }

/** Counts start again at midnight in UTC. */
const nextDay = (now: number) => (Math.floor(now / DAY) + 1) * DAY;
const n = (x: number) => x.toLocaleString('en');

export class FreeLimits {
  private readonly now: () => number;
  private readonly known = new Map<string, Known>();
  /** When requests of the last minute were sent. Services do not tell how many those were. */
  private readonly sent = new Map<string, number[]>();
  /** Connections whose limits do not count for now, and until when. */
  private readonly ignored = new Map<string, number>();

  constructor(now: () => number = Date.now) {
    this.now = now;
  }

  private counts(connection: Connection, limit: NonNullable<ProviderAdapter['freeLimit']>, fresh: boolean): Promise<Counts> {
    const now = this.now();
    const known = this.known.get(connection.id);
    if (known && !fresh && now - known.at < FRESH_MS && nextDay(known.at) > now) return known.counts;
    // Shared by everyone waiting for it, so one of them leaving does not cancel it.
    const counts = limit.left(connection, AbortSignal.timeout(10_000));
    this.known.set(connection.id, { at: now, counts });
    counts.catch(() => { if (this.known.get(connection.id)?.counts === counts) this.known.delete(connection.id); });
    return counts;
  }

  /** What is left for today, or null when the service has no such limit. Asking is free and does not count. */
  async left(connection: Connection, adapter: ProviderAdapter, fresh = false): Promise<FreeLeft | null> {
    if (!adapter.freeLimit) return null;
    const { used, limit, remaining } = await this.counts(connection, adapter.freeLimit, fresh);
    return { used, limit, remaining, resetsAt: nextDay(this.now()), perMinute: adapter.freeLimit.perMinute };
  }

  /**
   * Fails when a free request would be refused now, and says when it would not be. With `patient`
   * it waits out a full minute instead, for when stopping would lose an answer that already came.
   */
  async allow(connection: Connection, adapter: ProviderAdapter, model: string, signal: AbortSignal, patient = false): Promise<void> {
    const limit = adapter.freeLimit;
    if (!limit?.isFree(model) || (this.ignored.get(connection.id) ?? 0) > this.now()) return;
    const service = adapter.info.label;
    for (;;) {
      // Not being able to look must not stop anything: the service itself still says no when it has to.
      const counts = await this.counts(connection, limit, false).catch(() => null);
      if (signal.aborted) throw new HttpError(499, 'Cancelled.');
      const now = this.now();
      if (counts && counts.remaining <= 0) {
        const until = nextDay(now);
        throw new ProviderError(429, `You have used all ${n(counts.limit)} free requests that ${service} allows you today. There are new ones from ${clock(until)}, in ${inTime((until - now) / 1000, true)}. Wait until then, or pick another model.`, until - now + MARGIN_MS, connection.id);
      }
      const recent = (this.sent.get(connection.id) ?? []).filter((t) => t > now - MINUTE);
      if (recent.length < limit.perMinute) {
        this.sent.set(connection.id, [...recent, now]);
        if (counts) {
          counts.remaining -= 1;
          counts.used += 1;
        }
        return;
      }
      const wait = recent[0] + MINUTE - now + MARGIN_MS;
      if (!patient) throw new ProviderError(429, `${service} allows ${limit.perMinute} free requests a minute, and you have sent that many. There is room again in ${inTime(Math.ceil(wait / 1000))}.`, wait, connection.id);
      await sleep(wait, undefined, { signal }).catch(() => { throw new HttpError(499, 'Cancelled.'); });
    }
  }

  /** Sends free requests whatever the counts say, until they start again. Some accounts have no limit, which the counts do not show. */
  ignore(id: string): void { this.ignored.set(id, nextDay(this.now())); }

  /** Looks anew the next time, such as after the service said no all the same. */
  forget(id: string): void { this.known.delete(id); }
}
