/** Talking to AI services: time limits, waiting out rate limits, answers that come in pieces, and errors people can act on. */
import { setTimeout as sleep } from 'node:timers/promises';
import { HttpError, ProviderError } from '../errors.ts';

const TRIES = 3;
const LONGEST_WAIT_MS = 30_000;
const SIZE_LIMIT = 100e6;

export interface Call {
  /** Name of the service, for messages. */
  service: string;
  url: string;
  /** Kept out of every error message. */
  key?: string;
  /** Header that carries the key. Without one it is sent as a bearer token. */
  keyHeader?: string;
  /** Sent as JSON; its presence makes the request a POST. */
  body?: unknown;
  timeoutMs?: number;
  signal: AbortSignal;
}
export interface Answer { headers: Headers; body: Buffer }

/** When to give up on an answer that comes in pieces. As long as it keeps coming, it may take its time. */
export interface Patience {
  /** Without hearing anything at all. */
  quietMs: number;
  /** Hearing only that the service is still there, but nothing of the answer. */
  idleMs?: number;
}
const IDLE_MS = 10 * 60_000;
/** A model that keeps repeating itself would never end, and may be charging for it. */
const LONGEST_ANSWER_MS = 30 * 60_000;

/** What decides that waiting has been long enough. */
interface Limit { signal: AbortSignal; why: () => string; /** Something came. `news` when it was a part of the answer. */ heard: (news: boolean) => void; end: () => void }

const inWords = (ms: number) => (ms % 60_000 === 0 && ms > 60_000 ? `${ms / 60_000} minutes` : `${Math.round(ms / 1000)} seconds`);

function fixedLimit(service: string, ms: number): Limit {
  const signal = AbortSignal.timeout(ms);
  return { signal, why: () => `${service} took longer than ${inWords(ms)} to answer.`, heard: () => {}, end: () => {} };
}

function patientLimit(service: string, { quietMs, idleMs = IDLE_MS }: Patience): Limit {
  const stop = new AbortController();
  let why = '';
  const timers = new Map<string, NodeJS.Timeout>();
  const start = (name: string, ms: number, text: string) => {
    clearTimeout(timers.get(name));
    timers.set(name, setTimeout(() => { why = text; stop.abort(); }, ms));
  };
  const quiet = () => start('quiet', quietMs, `${service} stopped answering: nothing came for ${inWords(quietMs)}. Try again or pick another model.`);
  const idle = () => start('idle', idleMs, `${service} is still there, but sent nothing of the answer for ${inWords(idleMs)}. The model may be too busy, so try again or pick another.`);
  start('longest', LONGEST_ANSWER_MS, `The model was still writing after ${inWords(LONGEST_ANSWER_MS)}, so it was stopped. Try another model.`);
  quiet();
  idle();
  return {
    signal: stop.signal, why: () => why,
    heard: (news) => { quiet(); if (news) idle(); },
    end: () => timers.forEach((t) => clearTimeout(t)),
  };
}

/** Milliseconds asked for by a Retry-After header, which holds seconds or a date. */
function askedWait(header: string | null): number | null {
  if (header === null) return null;
  const seconds = Number(header);
  const wait = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(wait) ? Math.max(0, wait) : null;
}

/** The same from a header that OpenRouter sends with its own limits: the moment they end, in milliseconds since 1970. Others put other things there. */
function resetWait(header: string | null): number | null {
  const wait = Number(header) - Date.now();
  return Number(header) > 1e12 && wait < 32 * 86_400_000 ? Math.max(0, wait) : null;
}

async function readAll(response: Response): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > SIZE_LIMIT) throw new HttpError(502, 'The answer was too large.');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** The service's own explanation, wherever it put it. */
function explanation(body: Buffer): string {
  const text = body.toString('utf8');
  try {
    // Google sometimes wraps its errors in a list.
    const data = [JSON.parse(text)].flat()[0];
    const found = data?.error?.message ?? data?.error ?? data?.message ?? data?.detail;
    return typeof found === 'string' ? found : '';
  } catch {
    return /^\s*</.test(text) ? '' : text;
  }
}

function describe(service: string, status: number, reason: string): string {
  const why = reason.trim().replace(/\s+/g, ' ').slice(0, 300);
  const said = why ? ` It said: ${why}` : '';
  switch (status) {
    case 401: return `${service} did not accept the key. Check that it is complete and still active.${said}`;
    case 402: return `Your ${service} account is out of credit.${said}`;
    case 403: return `${service} does not allow this with your key.${said}`;
    case 404: return `${service} does not have that model or address.${said}`;
    case 429: return `${service} is limiting how many requests you can make. Wait a little and try again.${said}`;
    default: return status >= 500
      ? `${service} is having trouble (${status}). Try again in a while.${said}`
      : `${service} turned the request down (${status}).${said}`;
  }
}

export async function call(request: Call): Promise<Answer> {
  const { headers, answer } = await send(request, () => fixedLimit(request.service, request.timeoutMs ?? 60_000), readAll);
  return { headers, body: answer };
}

async function send<T>(
  { service, url, key, keyHeader, body, signal }: Call, limitBy: () => Limit, read: (response: Response, limit: Limit) => Promise<T>,
): Promise<{ headers: Headers; answer: T }> {
  const hide = (text: string) => (key ? text.replaceAll(key, '…') : text);
  /** The service may have done the work, and charge for it, without its answer getting here. */
  const unanswered = <E extends HttpError>(error: E): E => (body === undefined ? error : Object.assign(error, { used: {} }));
  for (let attempt = 1; ; attempt += 1) {
    if (signal.aborted) throw new HttpError(499, 'Cancelled.');
    const limit = limitBy();
    let response: Response | undefined;
    let refusal: Buffer;
    try {
      response = await fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(key ? (keyHeader ? { [keyHeader]: key } : { authorization: `Bearer ${key}` }) : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.any([signal, limit.signal]),
      });
      if (response.ok) return { headers: response.headers, answer: await read(response, limit) };
      refusal = await readAll(response);
    } catch (error) {
      if (signal.aborted) throw unanswered(new HttpError(499, 'Cancelled.'));
      if (limit.signal.aborted) throw unanswered(new ProviderError(0, limit.why()));
      // What the service itself said went wrong already tells whether it was charged for.
      if (error instanceof HttpError) throw error instanceof ProviderError ? error : unanswered(error);
      if (response?.ok) throw unanswered(new ProviderError(0, lost(service)));
      throw new ProviderError(0, `Could not reach ${service} at ${new URL(url).host}. Is it running, and are you online?`);
    } finally {
      limit.end();
    }

    // These two mean the request was not carried out, so asking again cannot charge twice.
    const asked = askedWait(response.headers.get('retry-after')) ?? (response.status === 429 ? resetWait(response.headers.get('x-ratelimit-reset')) : null);
    const wait = asked ?? 1000 * 2 ** (attempt - 1);
    if ((response.status === 429 || response.status === 503) && attempt < TRIES && wait <= LONGEST_WAIT_MS) {
      await sleep(wait, undefined, { signal }).catch(() => { throw new HttpError(499, 'Cancelled.'); });
      continue;
    }
    const reason = explanation(refusal);
    // Google answers 400 for a wrong key.
    const status = /API key (not valid|expired)/i.test(reason) ? 401 : response.status;
    throw new ProviderError(status, hide(describe(service, status, reason)), asked ?? undefined);
  }
}

export const lost = (service: string) => `The connection to ${service} was lost before the answer was complete. Try again.`;

export const callJson = async (request: Call): Promise<any> => jsonFrom(request, (await call(request)).body);

/** The failure that a service reports inside an otherwise successful answer, if there is one. */
export function failureIn({ service, key }: Pick<Call, 'service' | 'key'>, data: any): ProviderError | null {
  if (!data?.error) return null;
  const reason = explanation(Buffer.from(JSON.stringify(data)));
  const status = Number(data.error.code) || 200;
  return new ProviderError(status, describe(service, status, key ? reason.replaceAll(key, '…') : reason));
}

function jsonFrom(request: Call, body: Buffer): any {
  let data: any;
  try {
    data = JSON.parse(body.toString('utf8'));
  } catch {
    throw new ProviderError(200, `${request.service} sent something that is not JSON. Check the service's address.`);
  }
  const failure = failureIn(request, data);
  if (failure) throw failure;
  return data;
}

/**
 * Asks for an answer that comes in pieces, as server-sent events, and passes on each one. A service
 * that sends everything at once after all has its answer returned as `whole`. `ended` tells whether
 * it said that this was all.
 */
export async function callEvents(request: Call, patience: Patience, onEvent: (data: any) => void): Promise<{ whole?: any; ended: boolean }> {
  const { answer } = await send(request, () => patientLimit(request.service, patience), async (response, limit) => {
    if (!response.headers.get('content-type')?.includes('text/event-stream')) return { whole: jsonFrom(request, await readAll(response)), ended: true };
    let ended = false;
    const take = (text: string) => {
      if (text === '[DONE]') { ended = true; return; }
      let data: unknown;
      try {
        data = JSON.parse(text);
      } catch {
        // Not every service keeps to sending only JSON, and what matters is checked in the end.
        return;
      }
      limit.heard(true);
      onEvent(data);
    };
    const decoder = new TextDecoder();
    let size = 0;
    let rest = '';
    let lines: string[] = [];
    const line = (text: string) => {
      // A blank line ends an event. Lines starting with a colon only keep the connection open.
      if (text === '') {
        if (lines.length > 0) take(lines.join('\n'));
        lines = [];
      } else if (text.startsWith('data:')) lines.push(text.slice(5).replace(/^ /, ''));
    };
    for await (const chunk of response.body ?? []) {
      size += chunk.length;
      if (size > SIZE_LIMIT) throw new HttpError(502, 'The answer was too large.');
      limit.heard(false);
      const parts = (rest + decoder.decode(chunk, { stream: true })).split(/\r\n|\n|\r(?!$)/);
      rest = parts.pop()!;
      parts.forEach(line);
    }
    line(rest.replace(/\r$/, ''));
    line('');
    return { ended };
  });
  return answer;
}
