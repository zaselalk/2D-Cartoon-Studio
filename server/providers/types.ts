import type { Findings } from '../../src/ai/replies.ts';
import type { AiKind, ModelInfo, Progress, ProviderInfo, Used, WordTime } from '../../src/ai/types.ts';

export interface Connection {
  id: string;
  provider: string;
  label: string;
  /** Everything the provider's fields ask for, secrets included. Never send this to the page. */
  config: Record<string, string>;
}

export interface TextRequest {
  model: string;
  messages: { role: 'system' | 'user' | 'assistant'; content: string }[];
  /** A JSON schema the reply must match, for models that can be held to one. */
  schema?: { name: string; schema: Record<string, unknown> };
  /** How little to think, for models that can be told. Left out, the model decides. */
  think?: ModelInfo['thinksLess'];
}
/** Told now and then while an answer is being written. */
export type OnProgress = (progress: Progress) => void;
export interface TextResult { text: string; used: Used }

export interface SpeechRequest {
  model: string;
  voice?: string;
  text: string;
  /** What the provider lists about the model, if it was looked up. */
  info?: ModelInfo;
}
export interface SpeechResult { audio: Buffer; type: string; words?: WordTime[]; used: Used }

export interface ImageRequest {
  model: string;
  prompt: string;
  /** Such as "9:16". */
  aspectRatio: string;
  references?: { type: string; data: Buffer }[];
  /** Asks for a see-through background. Only for models that can. */
  transparent?: boolean;
  info?: ModelInfo;
}
/** Texts to be compared by what they mean. `query` is set for what is looked for, and left out for what is looked through. */
export interface EmbedRequest { model: string; texts: { title?: string; text: string }[]; query?: boolean }
export interface EmbedResult { vectors: number[][]; used: Used }

export interface ImageResult { image: Buffer; type: string; used: Used }

/**
 * One kind of AI service. To add a provider, write one of these and list it in
 * `index.ts`; the settings screen builds its form from `info.fields`.
 */
export interface ProviderAdapter {
  info: ProviderInfo;
  /** For services that limit free requests by the day and the minute. `left` asks how today's stand, which does not count as one. */
  freeLimit?: { isFree(model: string): boolean; perMinute: number; left(connection: Connection, signal: AbortSignal): Promise<{ used: number; limit: number; remaining: number }> };
  /** Checks a connection without spending anything. Returns a short confirmation. */
  test(connection: Connection, signal: AbortSignal): Promise<string>;
  listModels(connection: Connection, kind: AiKind, signal: AbortSignal): Promise<ModelInfo[]>;
  generateText(connection: Connection, request: TextRequest, signal: AbortSignal, onProgress?: OnProgress): Promise<TextResult>;
  /** Answers after searching the web, with the pages it cites. Only for services whose terms let the studio keep what was found. */
  search?(connection: Connection, request: TextRequest, signal: AbortSignal): Promise<Findings & { used: Used }>;
  generateSpeech(connection: Connection, request: SpeechRequest, signal: AbortSignal): Promise<SpeechResult>;
  /** Numbers for each text, close together when they mean similar things. */
  embed?(connection: Connection, request: EmbedRequest, signal: AbortSignal): Promise<EmbedResult>;
  generateImage(connection: Connection, request: ImageRequest, signal: AbortSignal): Promise<ImageResult>;
}
