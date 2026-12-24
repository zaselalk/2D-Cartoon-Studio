/** Reading what a request used up from a service's answer. */
import type { Used } from '../../src/ai/types.ts';
import { HttpError } from '../errors.ts';

/** Keeps only real amounts, since services leave out or empty what they do not count. */
export const count = (found: { [K in keyof Used]: unknown }): Used =>
  Object.fromEntries(Object.entries(found).filter(([, n]) => typeof n === 'number' && Number.isFinite(n) && n >= 0));

/** Takes the result out of an answer that has been paid for. If it turns out to be unusable, the error still says what it used. */
export function charged<T extends object>(used: Used, read: () => Promise<T>): Promise<T & { used: Used }>;
export function charged<T extends object>(used: Used, read: () => T): T & { used: Used };
export function charged<T extends object>(used: Used, read: () => T | Promise<T>) {
  const note = (error: unknown): never => {
    if (error instanceof HttpError) error.used = used;
    throw error;
  };
  try {
    const result = read();
    return result instanceof Promise ? result.then((r) => ({ ...r, used }), note) : { ...result, used };
  } catch (error) {
    return note(error);
  }
}
