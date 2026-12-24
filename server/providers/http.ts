/** Talking to AI services: time limits, waiting out rate limits, and errors people can act on. */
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

/** Milliseconds asked for by a Retry-After header, which holds seconds or a date. */
function askedWait(header: string | null): number | null {
  if (header === null) return null;
  const seconds = Number(header);
  const wait = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  return Number.isFinite(wait) ? Math.max(0, wait) : null;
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

export async function call({ service, url, key, keyHeader, body, timeoutMs = 60_000, signal }: Call): Promise<Answer> {
  const hide = (text: string) => (key ? text.replaceAll(key, '…') : text);
  /** The service may have done the work, and charge for it, without its answer getting here. */
  const unanswered = <E extends HttpError>(error: E): E => (body === undefined ? error : Object.assign(error, { used: {} }));
  for (let attempt = 1; ; attempt += 1) {
    if (signal.aborted) throw new HttpError(499, 'Cancelled.');
    const timeout = AbortSignal.timeout(timeoutMs);
    let response: Response;
    let answer: Buffer;
    try {
      response = await fetch(url, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          ...(key ? (keyHeader ? { [keyHeader]: key } : { authorization: `Bearer ${key}` }) : {}),
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: AbortSignal.any([signal, timeout]),
      });
      answer = await readAll(response);
    } catch (error) {
      if (signal.aborted) throw unanswered(new HttpError(499, 'Cancelled.'));
      if (timeout.aborted) throw unanswered(new ProviderError(0, `${service} took longer than ${Math.round(timeoutMs / 1000)} seconds to answer.`));
      if (error instanceof HttpError) throw unanswered(error);
      throw new ProviderError(0, `Could not reach ${service} at ${new URL(url).host}. Is it running, and are you online?`);
    }
    if (response.ok) return { headers: response.headers, body: answer };

    // These two mean the request was not carried out, so asking again cannot charge twice.
    const asked = askedWait(response.headers.get('retry-after'));
    const wait = asked ?? 1000 * 2 ** (attempt - 1);
    if ((response.status === 429 || response.status === 503) && attempt < TRIES && wait <= LONGEST_WAIT_MS) {
      await sleep(wait, undefined, { signal }).catch(() => { throw new HttpError(499, 'Cancelled.'); });
      continue;
    }
    const reason = explanation(answer);
    // Google answers 400 for a wrong key.
    const status = /API key (not valid|expired)/i.test(reason) ? 401 : response.status;
    throw new ProviderError(status, hide(describe(service, status, reason)), asked ?? undefined);
  }
}

export async function callJson(request: Call): Promise<any> {
  const { body } = await call(request);
  let data: any;
  try {
    data = JSON.parse(body.toString('utf8'));
  } catch {
    throw new ProviderError(200, `${request.service} sent something that is not JSON. Check the service's address.`);
  }
  // Some services report failures inside an otherwise successful answer.
  if (data?.error) {
    const reason = explanation(body);
    throw new ProviderError(Number(data.error.code) || 200, describe(request.service, Number(data.error.code) || 200, request.key ? reason.replaceAll(request.key, '…') : reason));
  }
  return data;
}
