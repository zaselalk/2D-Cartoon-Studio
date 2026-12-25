/** The chat format OpenRouter shares with OpenAI and most other services. */
import { ProviderError } from '../errors.ts';
import { type Call, callEvents, failureIn, lost, type Patience } from './http.ts';
import type { OnProgress, TextRequest, TextResult } from './types.ts';
import { charged, count } from './used.ts';

export const chatBody = ({ model, messages, schema }: TextRequest) => ({
  model,
  messages,
  ...(schema ? { response_format: { type: 'json_schema', json_schema: { name: schema.name, strict: true, schema: schema.schema } } } : {}),
});

/** Here the tokens written already include those spent on thinking. */
export const chatUsed = (data: any) => {
  const usage = data?.usage;
  return count({
    usd: usage?.cost,
    input: usage?.prompt_tokens, cached: usage?.prompt_tokens_details?.cached_tokens,
    output: usage?.completion_tokens, thinking: usage?.completion_tokens_details?.reasoning_tokens,
  });
};

/** Services count tokens only at the end, so until then this goes by the length of the text. */
export const roughTokens = (letters: number) => Math.round(letters / 4);

/** Has the answer sent in pieces and puts them together, in the form it has when it comes at once. */
export async function streamChat(request: Call & { body: object }, patience: Patience, onProgress?: OnProgress): Promise<any> {
  let [content, refusal, thought] = ['', '', 0];
  let usage: unknown;
  let finish: string | undefined;
  const { whole, ended } = await callEvents({ ...request, body: { ...request.body, stream: true } }, patience, (event) => {
    usage = event?.usage ?? usage;
    const choice = event?.choices?.[0];
    const failure = failureIn(request, event) ?? failureIn(request, choice);
    if (failure) throw content || thought ? Object.assign(failure, { used: chatUsed({ usage }) }) : failure;
    if (!choice) return;
    finish = choice.finish_reason ?? finish;
    const delta = choice.delta ?? {};
    const text = (x: unknown) => (typeof x === 'string' ? x : '');
    content += text(delta.content);
    refusal += text(delta.refusal);
    // Services have different names for what a model thinks.
    thought += text(delta.reasoning ?? delta.reasoning_content).length;
    if (content || thought) onProgress?.({ thinking: !content, tokens: roughTokens(thought + content.length) });
  });
  if (whole) return whole;
  if (!ended && !finish) throw Object.assign(new ProviderError(0, lost(request.service)), { used: chatUsed({ usage }) });
  return { choices: [{ message: { content, ...(refusal ? { refusal } : {}) }, finish_reason: finish }], usage };
}

export const readChat = (service: string, data: any): TextResult => charged(chatUsed(data), () => ({ text: textIn(service, data) }));

function textIn(service: string, data: any): string {
  const choice = data?.choices?.[0];
  if (choice?.error) throw new ProviderError(200, `${service} could not finish. It said: ${String(choice.error.message ?? '').slice(0, 300)}`);
  if (choice?.finish_reason === 'length') throw new ProviderError(200, 'The model ran out of room before finishing its answer. Try another model.');
  const text = choice?.message?.content;
  if (typeof text !== 'string' || text.trim() === '') {
    const refusal = choice?.message?.refusal;
    throw new ProviderError(200, refusal ? `The model declined: ${String(refusal).slice(0, 300)}` : `${service} sent an empty answer. Try again or pick another model.`);
  }
  return text;
}
