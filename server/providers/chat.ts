/** The chat format OpenRouter shares with OpenAI and most other services. */
import { ProviderError } from '../errors.ts';
import type { TextRequest, TextResult } from './types.ts';

export const chatBody = ({ model, messages, schema }: TextRequest) => ({
  model,
  messages,
  ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: schema.name, strict: true, schema: schema.schema } } } : {}),
});

export function readChat(service: string, data: any): TextResult {
  const choice = data?.choices?.[0];
  if (choice?.error) throw new ProviderError(200, `${service} could not finish. It said: ${String(choice.error.message ?? '').slice(0, 300)}`);
  if (choice?.finish_reason === 'length') throw new ProviderError(200, 'The model ran out of room before finishing its answer. Try another model.');
  const text = choice?.message?.content;
  if (typeof text !== 'string' || text.trim() === '') {
    const refusal = choice?.message?.refusal;
    throw new ProviderError(200, refusal ? `The model declined: ${String(refusal).slice(0, 300)}` : `${service} sent an empty answer. Try again or pick another model.`);
  }
  return { text, usd: typeof data.usage?.cost === 'number' ? data.usage.cost : null };
}
