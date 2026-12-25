/** Google AI Studio: Gemini models through Google's Interactions API. */
import type { AiKind, ModelInfo, VoiceInfo } from '../../src/ai/types.ts';
import { ProviderError } from '../errors.ts';
import { checked } from './embeddings.ts';
import { roughTokens } from './chat.ts';
import { callEvents, callJson, failureIn, lost } from './http.ts';
import { knownGoogle, TOKENS_PER_SECOND } from './knownModels.ts';
import { asAudio, asImage, wavSeconds } from './media.ts';
import type { Connection, OnProgress, ProviderAdapter } from './types.ts';
import { charged, count } from './used.ts';

const SERVICE = 'Google AI Studio';

/** From the voice tables at docs.cloud.google.com/text-to-speech/docs/gemini-tts and .../chirp3-hd, which agree. The others are male. */
const FEMALE = new Set('Achernar Aoede Autonoe Callirrhoe Despina Erinome Gacrux Kore Laomedeia Leda Pulcherrima Sulafat Vindemiatrix Zephyr'.split(' '));
/** The voices every speech model has, with Google's own one-word descriptions. */
export const STUDIO_VOICES: VoiceInfo[] = Object.entries({
  Zephyr: 'Bright', Puck: 'Upbeat', Charon: 'Informative', Kore: 'Firm', Fenrir: 'Excitable', Leda: 'Youthful', Orus: 'Firm',
  Aoede: 'Breezy', Callirrhoe: 'Easy-going', Autonoe: 'Bright', Enceladus: 'Breathy', Iapetus: 'Clear', Umbriel: 'Easy-going',
  Algieba: 'Smooth', Despina: 'Smooth', Erinome: 'Clear', Algenib: 'Gravelly', Rasalgethi: 'Informative', Laomedeia: 'Upbeat',
  Achernar: 'Soft', Alnilam: 'Firm', Schedar: 'Even', Gacrux: 'Mature', Pulcherrima: 'Forward', Achird: 'Friendly',
  Zubenelgenubi: 'Casual', Vindemiatrix: 'Gentle', Sadachbia: 'Lively', Sadaltager: 'Knowledgeable', Sulafat: 'Warm',
}).map(([id, note]) => ({ id, note, gender: FEMALE.has(id) ? 'female' : 'male' }));

/** Services write it as they like. Anything else is left out. */
const genderOf = (said: unknown): Pick<VoiceInfo, 'gender'> => {
  const word = String([said].flat()[0] ?? '').toLowerCase();
  return word === 'female' || word === 'male' ? { gender: word } : {};
};

/** Speech models from before the voice library know only the studio voices. */
const hasLibrary = (model: string) => !/^gemini-(2\.5|3\.1)-/.test(model);

/** Google lists every model together, so what one is for has to be read from its name. */
function kindOf(model: string): AiKind | null {
  if (/embedding|live|transcribe|translate|robotics|computer-use|decision|native-audio|omni/.test(model)) return null;
  if (!/^(gemini|gemma)-/.test(model)) return null;
  if (/-tts/.test(model)) return 'speech';
  return /-image|nano-banana/.test(model) ? 'image' : 'text';
}

/** Everything of one type that the model produced, leaving out its thinking. */
function outputs(data: any, type: 'text' | 'audio' | 'image'): any[] {
  const found = (data.steps ?? []).filter((s: any) => s.type === 'model_output').flatMap((s: any) => s.content ?? []).filter((c: any) => c.type === type);
  if (data.status === 'incomplete' && type === 'text') {
    throw new ProviderError(200, 'The model ran out of room before finishing its answer. Try another model.');
  }
  if (found.length === 0) {
    const reason = String(data.errors?.[0]?.message ?? data.errors?.[0]?.code ?? '').slice(0, 300);
    throw new ProviderError(200, `${SERVICE} sent no ${type === 'text' ? 'answer' : type === 'audio' ? 'sound' : 'picture'}.${reason ? ` It said: ${reason}` : ' Try again or pick another model.'}`);
  }
  return found;
}

/** Google says how much was used but not what it costs. It counts thinking apart from the answer, though both are charged alike. */
function tokensIn(data: any) {
  const { total_input_tokens: input, total_cached_tokens: cached, total_output_tokens: answer, total_thought_tokens: thinking } = data?.usage ?? {};
  // A model can run out of room while still thinking, and then there is no count for the answer.
  const output = answer === undefined && thinking === undefined ? undefined : (answer ?? 0) + (thinking ?? 0);
  return count({ input, cached, thinking, output });
}

/** `base` is replaceable so that tests can stand in for the real service. */
export function googleAiStudio(base = 'https://generativelanguage.googleapis.com/v1beta'): ProviderAdapter {
  const to = (connection: Connection, path: string, signal: AbortSignal) =>
    ({ service: SERVICE, url: base + path, key: connection.config.apiKey, keyHeader: 'x-goog-api-key', signal });

  /** `store: false` asks Google not to keep a copy of the request and its answer. */
  const interact = (connection: Connection, body: object, timeoutMs: number, signal: AbortSignal) =>
    callJson({ ...to(connection, '/interactions', signal), body: { ...body, store: false }, timeoutMs });

  /** The same with the answer sent in pieces, which are put together in the form it has when it comes at once. */
  async function interactLive(connection: Connection, body: object, signal: AbortSignal, onProgress?: OnProgress): Promise<any> {
    const request = { ...to(connection, '/interactions', signal), body: { ...body, store: false, stream: true } };
    const steps: { type?: string; content: { type: 'text'; text: string }[] }[] = [];
    let last: any;
    let [written, thought] = [0, 0];
    // Google says nothing while a model thinks, which can take minutes.
    const { whole } = await callEvents(request, { quietMs: 280_000 }, (event) => {
      const failure = failureIn(request, event);
      if (failure) throw steps.length > 0 ? Object.assign(failure, { used: tokensIn(last) }) : failure;
      if (event.usage) last = { ...last, usage: event.usage };
      if (event.interaction) last = { ...last, ...event.interaction };
      if (event.event_type === 'step.start') {
        steps[event.index] = { type: event.step?.type, content: [] };
        onProgress?.({ thinking: written === 0, tokens: roughTokens(written + thought) });
      }
      const delta = event.event_type === 'step.delta' ? event.delta : undefined;
      if (delta?.type === 'text' && typeof delta.text === 'string') {
        steps[event.index]?.content.push({ type: 'text', text: delta.text });
        if (steps[event.index]?.type === 'model_output') written += delta.text.length;
      } else if (delta?.type === 'thought_summary') thought += String(delta.content?.text ?? '').length;
      else return;
      onProgress?.({ thinking: written === 0, tokens: roughTokens(written + thought) });
    });
    if (whole) return whole;
    if (!last?.status || last.status === 'in_progress') throw Object.assign(new ProviderError(0, lost(SERVICE)), { used: tokensIn(last) });
    return { ...last, steps: steps.filter(Boolean) };
  }

  async function voiceLibrary(connection: Connection, signal: AbortSignal): Promise<VoiceInfo[]> {
    const listed: any[] = [];
    let page = '';
    // The limit only guards against a list that never ends.
    for (let i = 0; i < 10; i += 1) {
      const data = await callJson(to(connection, `/voices?page_size=1000${page && `&page_token=${encodeURIComponent(page)}`}`, signal));
      listed.push(...(data.voices ?? []));
      page = data.next_page_token ?? '';
      if (!page) break;
    }
    const studio = new Set(STUDIO_VOICES.map((v) => v.id));
    const describe = (v: any): VoiceInfo => ({
      id: v.id, name: v.display_name || v.id, note: [v.persona].flat().filter(Boolean).join(', ') || undefined,
      ...genderOf(v.gender), ...(typeof v.accent === 'string' && v.accent ? { accent: v.accent } : {}),
      ...(typeof [v.language_code].flat()[0] === 'string' ? { language: [v.language_code].flat()[0] } : {}),
    });
    const usable = listed.filter((v) => typeof v?.id === 'string' && !studio.has(v.id));
    return [
      ...usable.filter((v) => v.type !== 'prebuilt').map((v) => ({ ...describe(v), note: 'Your own voice' })),
      ...STUDIO_VOICES,
      ...usable.filter((v) => v.type === 'prebuilt').map(describe),
    ];
  }

  return {
    info: {
      id: 'google',
      embeds: 'gemini-embedding-2',
      label: 'Google AI Studio',
      about: 'Gemini models straight from Google: writing, voices and pictures. Has a free tier.',
      noSearch: 'Google does not allow what its search finds to be kept and turned into something else, so the studio does not use it.',
      fields: [{
        key: 'apiKey', label: 'API key', kind: 'secret', required: true,
        help: 'Create one at aistudio.google.com/apikey. On the free tier, Google may use what you send to improve its products.',
      }],
    },

    /** Newer models are told what a text is for in the text itself, and older ones in a field. */
    async embed(connection, { model, texts, query }, signal) {
      const older = model === 'gemini-embedding-001';
      const requests = texts.map(({ title, text }) => ({
        model: `models/${model}`,
        content: { parts: [{ text: older ? [title, text].filter(Boolean).join('. ') : query ? `task: search result | query: ${text}` : `title: ${title || 'none'} | text: ${text}` }] },
        ...(older ? { taskType: query ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT' } : {}),
      }));
      const data = await callJson({ ...to(connection, `/models/${encodeURIComponent(model)}:batchEmbedContents`, signal), body: { requests } });
      return charged(count({ input: data?.usageMetadata?.promptTokenCount }), () => ({ vectors: checked(SERVICE, data?.embeddings?.map((x: any) => x?.values), texts.length) }));
    },

    async test(connection, signal) {
      await callJson({ ...to(connection, '/models?pageSize=1', signal), timeoutMs: 20_000 });
      return 'Connected.';
    },

    async listModels(connection, kind, signal) {
      const { models = [] } = await callJson(to(connection, '/models?pageSize=1000', signal));
      const wanted: ModelInfo[] = models
        .map((m: any) => ({ id: String(m.name).replace(/^models\//, ''), name: m.displayName }))
        .filter((m: any) => kindOf(m.id) === kind)
        .map((m: any) => ({ id: m.id, name: m.name || m.id, ...(kind === 'text' && m.id.startsWith('gemini-') ? { structured: true } : {}), ...(kind === 'image' ? { references: 1 } : {}), ...knownGoogle(m.id) }));
      if (kind !== 'speech' || wanted.length === 0) return wanted;
      // The studio voices always work, so the library is a bonus rather than a must.
      const library = wanted.some((m) => hasLibrary(m.id)) ? await voiceLibrary(connection, signal).catch(() => STUDIO_VOICES) : STUDIO_VOICES;
      return wanted.map((m) => ({ ...m, voices: hasLibrary(m.id) ? library : STUDIO_VOICES }));
    },

    async generateText(connection, { model, messages, schema, think }, signal, onProgress) {
      const system = messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
      const data = await interactLive(connection, {
        model,
        ...(system ? { system_instruction: system } : {}),
        input: messages.filter((m) => m.role !== 'system').map((m) => ({
          type: m.role === 'assistant' ? 'model_output' : 'user_input', content: [{ type: 'text', text: m.content }],
        })),
        ...(schema ? { response_format: { type: 'text', mime_type: 'application/json', schema: schema.schema } } : {}),
        ...(think && think !== 'none' ? { generation_config: { thinking_level: think } } : {}),
      }, signal, onProgress);
      return charged(tokensIn(data), () => {
        const text = outputs(data, 'text').map((c) => c.text ?? '').join('');
        if (!text.trim()) throw new ProviderError(200, `${SERVICE} sent an empty answer. Try again or pick another model.`);
        return { text };
      });
    },

    async generateSpeech(connection, { model, voice, text }, signal) {
      const data = await interact(connection, {
        model, input: text, response_format: { type: 'audio' }, generation_config: { speech_config: [{ voice: voice ?? 'Kore' }] },
      }, 180_000, signal);
      const used = { ...tokensIn(data), characters: text.length };
      const { audio, type } = charged(used, () => {
        const sound = outputs(data, 'audio').at(-1);
        return asAudio(SERVICE, Buffer.from(sound.data ?? '', 'base64'), sound.mime_type ?? '');
      });
      return { audio, type, used: { ...used, ...count({ seconds: used.output ? used.output / TOKENS_PER_SECOND : wavSeconds(audio) }) } };
    },

    async generateImage(connection, { model, prompt, aspectRatio, references = [], transparent }, signal) {
      const data = await interact(connection, {
        model,
        input: [{ type: 'text', text: prompt }, ...references.map((r) => ({ type: 'image', mime_type: r.type, data: r.data.toString('base64') }))],
        response_format: { type: 'image', aspect_ratio: aspectRatio, ...(transparent ? { background: 'transparent' } : {}) },
      }, 300_000, signal);
      const used = tokensIn(data);
      const { image, type } = charged(used, () => asImage(SERVICE, Buffer.from(outputs(data, 'image').at(-1).data ?? '', 'base64')));
      return { image, type, used: { ...used, pictures: 1 } };
    },
  };
}
