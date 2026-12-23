import { demo } from './demo.ts';
import { googleAiStudio } from './google.ts';
import { openAiCompatible } from './openaiCompatible.ts';
import { openRouter } from './openrouter.ts';
import type { ProviderAdapter } from './types.ts';

/** Every provider the studio knows, in the order the settings screen offers them. */
export const defaultProviders = (): ProviderAdapter[] => [openRouter(), googleAiStudio(), openAiCompatible, demo];
