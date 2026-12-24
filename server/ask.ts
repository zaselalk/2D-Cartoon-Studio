import type { z } from 'zod';

/** Separates instructions from the material to work on, which is always JSON. */
export const INPUT_MARK = '\n\nINPUT\n';

/** One request for an answer in a given form. */
export interface Ask<T> { system: string; prompt: string; schema: z.ZodType<T> }
