import type { AiKind, ModelInfo, ProviderInfo, WordTime } from '../../src/ai/types.ts';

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
}
export interface TextResult { text: string; usd: number | null }

export interface SpeechRequest {
  model: string;
  voice?: string;
  text: string;
  /** What the provider lists about the model, if it was looked up. */
  info?: ModelInfo;
}
export interface SpeechResult { audio: Buffer; type: string; words?: WordTime[]; usd: number | null }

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
export interface ImageResult { image: Buffer; type: string; usd: number | null }

/**
 * One kind of AI service. To add a provider, write one of these and list it in
 * `index.ts`; the settings screen builds its form from `info.fields`.
 */
export interface ProviderAdapter {
  info: ProviderInfo;
  /** Checks a connection without spending anything. Returns a short confirmation. */
  test(connection: Connection, signal: AbortSignal): Promise<string>;
  listModels(connection: Connection, kind: AiKind, signal: AbortSignal): Promise<ModelInfo[]>;
  generateText(connection: Connection, request: TextRequest, signal: AbortSignal): Promise<TextResult>;
  generateSpeech(connection: Connection, request: SpeechRequest, signal: AbortSignal): Promise<SpeechResult>;
  generateImage(connection: Connection, request: ImageRequest, signal: AbortSignal): Promise<ImageResult>;
}
