/** Turning words into numbers that are close together when the words mean similar things, in the format OpenRouter shares with OpenAI and most other services. */
import { ProviderError } from '../errors.ts';
import type { EmbedRequest, EmbedResult } from './types.ts';
import { charged, count } from './used.ts';

export const embedBody = ({ model, texts }: EmbedRequest) =>
  ({ model, input: texts.map(({ title, text }) => [title, text].filter(Boolean).join('. ')), encoding_format: 'float' });

/** Each answer has to belong to the text in the same place, so one that is short or uneven is no use. */
export function checked(service: string, vectors: unknown, wanted: number): number[][] {
  const good = Array.isArray(vectors) && vectors.length === wanted
    && vectors.every((v) => Array.isArray(v) && v.length > 0 && v.length === vectors[0].length && v.every(Number.isFinite));
  if (!good) throw new ProviderError(200, `${service} sent an answer that cannot be used for searching. Check that the model is one for “embeddings”.`);
  return vectors as number[][];
}

export const readEmbeddings = (service: string, data: any, wanted: number): EmbedResult =>
  charged(count({ usd: data?.usage?.cost, input: data?.usage?.prompt_tokens }), () => {
    const list = Array.isArray(data?.data) ? [...data.data].sort((a, b) => (a?.index ?? 0) - (b?.index ?? 0)) : [];
    return { vectors: checked(service, list.map((x) => x?.embedding), wanted) };
  });
