import type { Used } from '../src/ai/types.ts';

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
  constructor(providerStatus: number, message: string) {
    super(502, message);
    this.providerStatus = providerStatus;
  }
}
