import { setTimeout as sleep } from 'node:timers/promises';
import type { ModelInfo } from '../../src/ai/types.ts';
import { ProviderError } from '../errors.ts';
import { chatBody, readChat } from './chat.ts';
import { call, callJson } from './http.ts';
import { asAudio, asImage } from './media.ts';
import type { Connection, ProviderAdapter } from './types.ts';

const SERVICE = 'OpenRouter';

/** Dollars per million tokens, from a price per token. */
const perMillion = (price: unknown) => `$${+(Number(price) * 1e6).toFixed(2)}`;
const isFree = (pricing: any) => !!pricing && Object.values(pricing).every((p) => typeof p === 'object' || Number(p) === 0);

/** `base` is replaceable so that tests can stand in for the real service. */
export function openRouter(base = 'https://openrouter.ai/api/v1'): ProviderAdapter {
  const to = (connection: Connection, path: string, signal: AbortSignal) =>
    ({ service: SERVICE, url: base + path, key: connection.config.apiKey, signal });

  /** Speech answers carry no price; it can be looked up a moment later. */
  async function costOf(connection: Connection, generation: string | null, signal: AbortSignal): Promise<number | null> {
    if (!generation) return null;
    for (const wait of [300, 900, 1800]) {
      try {
        await sleep(wait, undefined, { signal });
        const { data } = await callJson({ ...to(connection, `/generation?id=${encodeURIComponent(generation)}`, signal), timeoutMs: 5000 });
        if (typeof data?.total_cost === 'number') return data.total_cost;
      } catch {
        // Not knowing the price must never lose a recording that was paid for.
        if (signal.aborted) return null;
      }
    }
    return null;
  }

  return {
    info: {
      id: 'openrouter',
      label: 'OpenRouter',
      about: 'One key for hundreds of models from many companies: writing, voices and pictures.',
      fields: [{
        key: 'apiKey', label: 'API key', kind: 'secret', required: true, placeholder: 'sk-or-…',
        help: 'Create one at openrouter.ai/keys. Setting a credit limit on it is a good idea.',
      }],
    },

    async test(connection, signal) {
      const { data } = await callJson({ ...to(connection, '/key', signal), timeoutMs: 20_000 });
      return typeof data?.limit_remaining === 'number'
        ? `Connected. This key can still spend $${data.limit_remaining.toFixed(2)}.`
        : 'Connected. This key has no spending limit of its own.';
    },

    async listModels(connection, kind, signal) {
      const get = async (path: string): Promise<any[]> => (await callJson(to(connection, path, signal))).data ?? [];
      if (kind === 'text') {
        return (await get('/models')).filter((m) => m.architecture?.output_modalities?.join() === 'text').map((m): ModelInfo => {
          const free = isFree(m.pricing);
          return {
            id: m.id, name: m.name, free,
            price: free ? 'Free' : `${perMillion(m.pricing?.prompt)} in, ${perMillion(m.pricing?.completion)} out per million tokens`,
            structured: !!m.supported_parameters?.includes('structured_outputs'),
          };
        });
      }
      if (kind === 'speech') {
        const [models, priced] = await Promise.all([get('/audio/speech/models'), get('/models?output_modalities=speech')]);
        const listed = new Map(priced.map((m) => [m.id, m]));
        return models.map((m): ModelInfo => {
          const can = m.output_modalities?.[0]?.supported_parameters ?? {};
          const free = isFree(listed.get(m.id)?.pricing);
          const voices: string[] | undefined = can.voice?.values ?? listed.get(m.id)?.supported_voices;
          return {
            id: m.id, name: m.name, free, price: free ? 'Free' : undefined,
            voices: voices?.length ? voices.map((v) => ({ id: v })) : undefined,
            formats: can.response_format?.values,
            wordTimes: !!can.timestamp_granularities?.values?.includes('word'),
          };
        });
      }
      // Models without a shape setting are tools such as background removers.
      return (await get('/images/models')).filter((m) => m.supported_parameters?.aspect_ratio).map((m): ModelInfo => ({
        id: m.id, name: m.name, references: m.supported_parameters.input_references?.max ?? 0,
      }));
    },

    async generateText(connection, request, signal) {
      const data = await callJson({
        ...to(connection, '/chat/completions', signal),
        // Without this a schema can be dropped silently by a host that does not support it.
        body: { ...chatBody(request), ...(request.schema ? { provider: { require_parameters: true } } : {}) },
        timeoutMs: 240_000,
      });
      return readChat(SERVICE, data);
    },

    async generateSpeech(connection, { model, voice, text, info }, signal) {
      const format = ['mp3', 'wav', 'pcm'].find((f) => info?.formats?.includes(f)) ?? 'mp3';
      const { headers, body } = await call({
        ...to(connection, '/audio/speech', signal),
        body: { model, input: text, voice, response_format: format, ...(info?.wordTimes ? { timestamp_granularities: ['word'] } : {}) },
        timeoutMs: 180_000,
      });
      let sound = body;
      let declared = headers.get('content-type') ?? '';
      let words;
      if (declared.includes('json')) {
        const data = JSON.parse(body.toString('utf8'));
        if (typeof data.audio !== 'string') throw new ProviderError(200, `${SERVICE} sent no sound. It said: ${String(data.error?.message ?? '').slice(0, 300)}`);
        sound = Buffer.from(data.audio, 'base64');
        declared = data.media_type ?? '';
        words = data.words;
      }
      const usd = await costOf(connection, headers.get('x-generation-id'), signal);
      return { ...asAudio(SERVICE, sound, declared), words, usd };
    },

    async generateImage(connection, { model, prompt, aspectRatio, references = [] }, signal) {
      const data = await callJson({
        ...to(connection, '/images', signal),
        body: {
          model, prompt, aspect_ratio: aspectRatio,
          ...(references.length ? {
            input_references: references.map((r) => ({ type: 'image_url', image_url: { url: `data:${r.type};base64,${r.data.toString('base64')}` } })),
          } : {}),
        },
        timeoutMs: 300_000,
      });
      const picture = data.data?.[0]?.b64_json;
      if (typeof picture !== 'string') throw new ProviderError(200, `${SERVICE} sent no picture. Try again or pick another model.`);
      return { ...asImage(SERVICE, Buffer.from(picture, 'base64')), usd: typeof data.usage?.cost === 'number' ? data.usage.cost : null };
    },
  };
}
