import type { Refusal, Used } from '../src/ai/types.ts';

/** An error whose message is meant for the person using the studio. */
export class HttpError extends Error {
  readonly status: number;
  /** Set when a service may charge for the request that failed. Empty when it is not known what it used. */
  used?: Used;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

/** A provider refused or failed. `providerStatus` is what it answered, or 0 when it never did. */
export class ProviderError extends HttpError {
  readonly providerStatus: number;
  /** How long the service asked to be left alone. */
  readonly waitMs?: number;
  /** The connection whose limit the studio kept to by not sending this at all. */
  readonly held?: string;
  constructor(providerStatus: number, message: string, waitMs?: number, held?: string) {
    super(502, message);
    this.providerStatus = providerStatus;
    this.waitMs = waitMs;
    this.held = held;
  }
}

/** Whether the next request would fail for the same reason. */
export function refusalOf(error: unknown): Refusal | undefined {
  if (!(error instanceof ProviderError)) return undefined;
  switch (error.providerStatus) {
    case 401: return 'key';
    case 402: return 'credit';
    case 429: case 503: return 'limited';
    // One that took too long was sent, and says nothing about the next.
    case 0: return error.used ? undefined : 'unreachable';
    default: return undefined;
  }
}
