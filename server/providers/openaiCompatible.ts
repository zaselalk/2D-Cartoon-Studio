import type { ModelInfo } from '../../src/ai/types.ts';
import { ProviderError } from '../errors.ts';
import { chatBody, readChat, streamChat } from './chat.ts';
import { embedBody, readEmbeddings } from './embeddings.ts';
import { call, callJson } from './http.ts';
import { asAudio, asImage } from './media.ts';
import type { Connection, ProviderAdapter } from './types.ts';
import { charged, count } from './used.ts';

const to = ({ label, config }: Connection, path: string, signal: AbortSignal) =>
  ({ service: label, url: config.baseUrl + path, key: config.apiKey || undefined, signal });

/** Sizes these services accept, by whether the picture is tall, wide or square. */
function sizeFor(aspectRatio: string): string {
  const [w, h] = aspectRatio.split(':').map(Number);
  return w === h ? '1024x1024' : w < h ? '1024x1536' : '1536x1024';
}

export const openAiCompatible: ProviderAdapter = {
  info: {
    embeds: 'text-embedding-3-small',
    id: 'openai-compatible',
    label: 'OpenAI-compatible',
    about: 'OpenAI itself, or any service or program that works the same way, including ones on this computer.',
    fields: [
      { key: 'baseUrl', label: 'Address', kind: 'url', required: true, placeholder: 'https://api.example.com/v1', help: 'Usually ends in /v1.' },
      { key: 'apiKey', label: 'API key', kind: 'secret', required: false, help: 'Leave empty for programs on this computer that do not need one.' },
    ],
    presets: [
      { label: 'OpenAI', config: { baseUrl: 'https://api.openai.com/v1' } },
      { label: 'Groq', config: { baseUrl: 'https://api.groq.com/openai/v1' } },
      { label: 'DeepSeek', config: { baseUrl: 'https://api.deepseek.com/v1' } },
      { label: 'Ollama', config: { baseUrl: 'http://localhost:11434/v1' } },
      { label: 'LM Studio', config: { baseUrl: 'http://localhost:1234/v1' } },
    ],
  },

  async test(connection, signal) {
    try {
      const { data } = await callJson({ ...to(connection, '/models', signal), timeoutMs: 20_000 });
      return Array.isArray(data) ? `Connected. ${data.length} ${data.length === 1 ? 'model' : 'models'} found.` : 'Connected.';
    } catch (error) {
      if (error instanceof ProviderError && [404, 405, 501].includes(error.providerStatus)) {
        return 'It answered, but does not list its models. Type the model name yourself, then use Try it.';
      }
      throw error;
    }
  },

  /** These services list every model together, without saying what each can do. */
  async listModels(connection, _kind, signal) {
    const { data } = await callJson({ ...to(connection, '/models', signal), timeoutMs: 20_000 });
    if (!Array.isArray(data)) return [];
    return data.filter((m) => typeof m?.id === 'string').map((m): ModelInfo => ({ id: m.id, name: m.id })).sort((a, b) => a.id.localeCompare(b.id));
  },

  async generateText(connection, request, signal, onProgress) {
    const asked = { ...to(connection, '/chat/completions', signal), body: chatBody(request) };
    try {
      // Models on a home computer can be slow to load, and say nothing until they have.
      return readChat(connection.label, await streamChat({ ...asked, body: { ...asked.body, stream_options: { include_usage: true } } }, { quietMs: 280_000 }, onProgress));
    } catch (error) {
      // Some turn down answers in pieces, such as OpenAI for accounts it has not verified.
      if (!(error instanceof ProviderError) || ![400, 403, 422].includes(error.providerStatus) || !/stream/i.test(error.message)) throw error;
      return readChat(connection.label, await callJson({ ...asked, timeoutMs: 280_000 }));
    }
  },

  async embed(connection, request, signal) {
    return readEmbeddings(connection.label, await callJson({ ...to(connection, '/embeddings', signal), body: embedBody(request) }), request.texts.length);
  },

  async generateSpeech(connection, { model, voice, text }, signal) {
    const { headers, body } = await call({
      ...to(connection, '/audio/speech', signal),
      body: { model, input: text, voice, response_format: 'mp3' },
      timeoutMs: 300_000,
    });
    return charged({ characters: text.length }, () => asAudio(connection.label, body, headers.get('content-type') ?? ''));
  },

  async generateImage(connection, { model, prompt, aspectRatio }, signal) {
    const data = await callJson({
      ...to(connection, '/images/generations', signal), body: { model, prompt, n: 1, size: sizeFor(aspectRatio) }, timeoutMs: 300_000,
    });
    const { b64_json: inline, url } = data.data?.[0] ?? {};
    const used = count({ input: data.usage?.input_tokens, output: data.usage?.output_tokens });
    const { image, type } = await charged(used, async () => {
      if (typeof inline === 'string') return asImage(connection.label, Buffer.from(inline, 'base64'));
      if (typeof url !== 'string' || !/^https?:/.test(url)) throw new ProviderError(200, `${connection.label} sent no picture.`);
      // The key belongs to the service, not to wherever it stores pictures.
      const { body } = await call({ service: connection.label, url, signal });
      return asImage(connection.label, body);
    });
    return { image, type, used: { ...used, pictures: 1 } };
  },
};
