import { setTimeout as sleep } from 'node:timers/promises';
import { z } from 'zod';
import { isLimited } from '../../src/ai/progress.ts';
import type { ModelInfo, Scores } from '../../src/ai/types.ts';
import { ProviderError } from '../errors.ts';
import { chatBody, chatUsed, readChat, streamChat } from './chat.ts';
import { embedBody, readEmbeddings } from './embeddings.ts';
import { call, callJson } from './http.ts';
import { STUDIO_VOICES } from './google.ts';
import { knownGoogle } from './knownModels.ts';
import { readSearch } from './search.ts';
import { asAudio, asImage, wavSeconds } from './media.ts';
import type { Connection, ProviderAdapter } from './types.ts';
import { charged, count } from './used.ts';

const SERVICE = 'OpenRouter';
const freeSchema = z.object({ used: z.number(), limit: z.number(), remaining: z.number() });

/** Dollars per million tokens, from a price per token. */
const perMillion = (price: unknown) => `$${+(Number(price) * 1e6).toFixed(2)}`;
/** A price as a number, unless it is missing or stands for "it depends", which is written as -1. */
const dollars = (price: unknown) => (price !== undefined && price !== null && Number(price) >= 0 ? Number(price) : undefined);

/** Test results listed with a model, under the studio's own names. Voices are judged in two contests, which are averaged. */
function scoresOf(listed: any): Scores | undefined {
  const elo = (...categories: string[]) => {
    const found = (listed?.benchmarks?.design_arena ?? []).filter((d: any) => d.arena === 'models' && categories.includes(d.category) && d.elo > 0);
    return found.length ? Math.round(found.reduce((sum: number, d: any) => sum + d.elo, 0) / found.length) : undefined;
  };
  const scores: Scores = {
    thinking: listed?.benchmarks?.artificial_analysis?.intelligence_index ?? undefined,
    svg: elo('svg'), picture: elo('image'), voice: elo('audiorealism', 'text-to-speech'),
  };
  return Object.values(scores).some((v) => v !== undefined) ? scores : undefined;
}

/** What the list leaves open about Google's models, from Google's own pages. */
const fromGoogle = (id: string) => {
  const { languages, transparent, rates } = id.startsWith('google/') ? knownGoogle(id.slice(7)) : {};
  return { languages, transparent, picture: rates?.picture };
};

/** The least thinking a model can be asked for, unless it already thinks that little by itself. */
function lessThinking(m: any): ModelInfo['thinksLess'] {
  const can = m.reasoning;
  if (!can || can.default_enabled === false || ['low', 'minimal', 'none'].includes(can.default_effort)) return undefined;
  // Without a list of levels it can at most be turned off, and with an empty one every level goes.
  if (can.supported_efforts === undefined) return can.mandatory === false ? 'none' : undefined;
  const level = (['low', 'minimal', 'none'] as const).find((x) => !can.supported_efforts || can.supported_efforts.includes(x));
  return level === 'none' && can.mandatory ? undefined : level;
}

const isFree = (pricing: any) => !!pricing && Object.values(pricing).every((p) => typeof p === 'object' || Number(p) === 0);

/** `base` is replaceable so that tests can stand in for the real service. */
export function openRouter(base = 'https://openrouter.ai/api/v1'): ProviderAdapter {
  const to = (connection: Connection, path: string, signal: AbortSignal) =>
    ({ service: SERVICE, url: base + path, key: connection.config.apiKey, signal });

  /** Speech answers carry no price; it can be looked up a moment later. */
  async function costOf(connection: Connection, generation: string | null, signal: AbortSignal): Promise<number | undefined> {
    if (!generation) return undefined;
    for (const wait of [300, 900, 1800]) {
      try {
        await sleep(wait, undefined, { signal });
        const { data } = await callJson({ ...to(connection, `/generation?id=${encodeURIComponent(generation)}`, signal), timeoutMs: 5000 });
        if (typeof data?.total_cost === 'number') return data.total_cost;
      } catch {
        // Not knowing the price must never lose a recording that was paid for.
        if (signal.aborted) return undefined;
      }
    }
    return undefined;
  }

  /** The price of one picture of about a megapixel, where it is charged that way. */
  async function pictureOf(connection: Connection, id: string, signal: AbortSignal): Promise<number | undefined> {
    const { endpoints } = await callJson({ ...to(connection, `/images/models/${id}/endpoints`, signal), timeoutMs: 15_000 });
    const prices: any[] = (endpoints?.[0]?.pricing ?? []).filter((x: any) => x.billable === 'output_image' && (x.unit === 'image' || x.unit === 'megapixel'));
    return dollars((prices.find((x) => /(^|_)1k$/i.test(x.variant ?? '')) ?? prices[0])?.cost_usd);
  }

  return {
    info: {
      id: 'openrouter',
      embeds: 'openai/text-embedding-3-small',
      label: 'OpenRouter',
      about: 'One key for hundreds of models from many companies: writing, voices and pictures.',
      searches: true,
      limitsFree: true,
      fields: [{
        key: 'apiKey', label: 'API key', kind: 'secret', required: true, placeholder: 'sk-or-…',
        help: 'Create one at openrouter.ai/keys. Setting a credit limit on it is a good idea.',
      }],
    },

    freeLimit: {
      isFree: isLimited,
      perMinute: 20,
      async left(connection, signal) {
        const { data } = await callJson({ ...to(connection, '/key', signal), timeoutMs: 10_000 });
        const counts = freeSchema.safeParse(data?.free_model_daily_requests);
        if (!counts.success) throw new ProviderError(200, `${SERVICE} did not say how many free requests are left.`);
        return counts.data;
      },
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
        // Some entries only take work in batches that are answered hours later.
        const chats = (m: any) => !m.endpoints || m.endpoints.includes('/api/v1/chat/completions');
        return (await get('/models')).filter((m) => m.architecture?.output_modalities?.join() === 'text' && chats(m)).map((m): ModelInfo => {
          const free = isFree(m.pricing);
          return {
            id: m.id, name: m.name, free,
            price: free ? 'Free' : `${perMillion(m.pricing?.prompt)} in, ${perMillion(m.pricing?.completion)} out per million tokens`,
            structured: !!m.supported_parameters?.includes('structured_outputs'),
            rates: { input: dollars(m.pricing?.prompt), output: dollars(m.pricing?.completion) },
            scores: scoresOf(m),
            context: m.context_length ?? undefined,
            search: !!m.supported_parameters?.includes('tools'),
            thinksLess: lessThinking(m),
            ends: m.expiration_date ?? undefined,
          };
        });
      }
      if (kind === 'speech') {
        const [models, priced] = await Promise.all([get('/audio/speech/models'), get('/models?output_modalities=speech')]);
        const listed = new Map(priced.map((m) => [m.id, m]));
        return models.map((m): ModelInfo => {
          const can = m.output_modalities?.[0]?.supported_parameters ?? {};
          const about = listed.get(m.id);
          const free = isFree(about?.pricing);
          const [input, output] = [dollars(about?.pricing?.prompt), dollars(about?.pricing?.completion)];
          const voices: string[] | undefined = can.voice?.values ?? listed.get(m.id)?.supported_voices;
          return {
            id: m.id, name: m.name, free, price: free ? 'Free' : undefined,
            voices: voices?.length ? voices.map((v) => (m.id.startsWith('google/') ? STUDIO_VOICES.find((x) => x.id === v) : undefined) ?? { id: v }) : undefined,
            formats: can.response_format?.values,
            wordTimes: !!can.timestamp_granularities?.values?.includes('word'),
            // Most are billed by the character. Those with a price for the sound count it in units of their own, known only for Google's.
            rates: output === 0 ? { character: input } : output && m.id.startsWith('google/') ? { input, second: output * 25 } : undefined,
            scores: scoresOf(about),
            languages: m.output_modalities?.[0]?.languages ?? fromGoogle(m.id).languages,
            ends: about?.expiration_date ?? undefined,
          };
        });
      }
      const [models, listed] = await Promise.all([get('/images/models'), get('/models?output_modalities=image').catch(() => [])]);
      const about = new Map(listed.map((m) => [m.id, m]));
      // Models without a shape setting are tools such as background removers.
      return Promise.all(models.filter((m) => m.supported_parameters?.aspect_ratio).map(async (m): Promise<ModelInfo> => {
        const can = m.supported_parameters;
        const known = fromGoogle(m.id);
        const scores = scoresOf(about.get(m.id));
        // Prices need a request per model, so only those that could be suggested are looked up.
        const picture = known.picture ?? (scores ? await pictureOf(connection, m.id, signal).catch(() => undefined) : undefined);
        return {
          id: m.id, name: m.name, references: can.input_references?.max ?? 0, formats: can.output_format?.values,
          price: picture === undefined ? undefined : `about $${+picture.toFixed(3)} a picture`,
          rates: picture === undefined ? undefined : { picture },
          scores,
          transparent: known.transparent ?? !!can.background?.values?.includes('transparent'),
          shapes: can.aspect_ratio.values,
          ends: about.get(m.id)?.expiration_date ?? undefined,
        };
      }));
    },

    async embed(connection, request, signal) {
      return readEmbeddings(SERVICE, await callJson({ ...to(connection, '/embeddings', signal), body: embedBody(request) }), request.texts.length);
    },

    async generateText(connection, request, signal, onProgress) {
      const { think } = request;
      const data = await streamChat({
        ...to(connection, '/chat/completions', signal),
        body: {
          ...chatBody(request),
          ...(think ? { reasoning: think === 'none' ? { enabled: false } : { effort: think } } : {}),
          // Without this a schema can be dropped silently by a host that does not support it.
          ...(request.schema ? { provider: { require_parameters: true } } : {}),
        },
      }, { quietMs: 120_000 }, onProgress);
      return readChat(SERVICE, data);
    },

    async search(connection, { model, messages }, signal) {
      const data = await callJson({
        ...to(connection, '/responses', signal),
        body: {
          model, input: messages,
          // The search service is named because each has its own terms, and this one lets its results be turned into something else.
          tools: [{ type: 'openrouter:web_search', parameters: { engine: 'parallel', max_results: 6, max_total_results: 24 } }],
          max_tool_calls: 6,
        },
        timeoutMs: 300_000,
      });
      const usage = data?.usage;
      const used = count({ usd: usage?.cost, input: usage?.input_tokens, output: usage?.output_tokens });
      return charged(used, () => readSearch(SERVICE, data));
    },

    async generateSpeech(connection, { model, voice, text, info }, signal) {
      const format = ['mp3', 'wav', 'pcm'].find((f) => info?.formats?.includes(f)) ?? 'mp3';
      const { headers, body } = await call({
        ...to(connection, '/audio/speech', signal),
        body: { model, input: text, voice, response_format: format, ...(info?.wordTimes ? { timestamp_granularities: ['word'] } : {}) },
        timeoutMs: 180_000,
      });
      const used = { ...count({ usd: await costOf(connection, headers.get('x-generation-id'), signal) }), characters: text.length };
      const { audio, type, words } = charged(used, () => {
        const declared = headers.get('content-type') ?? '';
        if (!declared.includes('json')) return { ...asAudio(SERVICE, body, declared), words: undefined };
        const data = JSON.parse(body.toString('utf8'));
        if (typeof data.audio !== 'string') throw new ProviderError(200, `${SERVICE} sent no sound. It said: ${String(data.error?.message ?? '').slice(0, 300)}`);
        return { ...asAudio(SERVICE, Buffer.from(data.audio, 'base64'), data.media_type ?? ''), words: data.words };
      });
      return { audio, type, words, used: { ...used, ...count({ seconds: wavSeconds(audio) }) } };
    },

    async generateImage(connection, { model, prompt, aspectRatio, references = [], transparent, info }, signal) {
      const data = await callJson({
        ...to(connection, '/images', signal),
        body: {
          model, prompt, aspect_ratio: aspectRatio,
          ...(transparent ? { background: 'transparent', ...(info?.formats?.includes('png') ? { output_format: 'png' } : {}) } : {}),
          ...(references.length ? {
            input_references: references.map((r) => ({ type: 'image_url', image_url: { url: `data:${r.type};base64,${r.data.toString('base64')}` } })),
          } : {}),
        },
        timeoutMs: 300_000,
      });
      const picture = data.data?.[0]?.b64_json;
      const used = chatUsed(data);
      const { image, type } = charged(used, () => {
        if (typeof picture !== 'string') throw new ProviderError(200, `${SERVICE} sent no picture. Try again or pick another model.`);
        return asImage(SERVICE, Buffer.from(picture, 'base64'));
      });
      return { image, type, used: { ...used, pictures: 1 } };
    },
  };
}
