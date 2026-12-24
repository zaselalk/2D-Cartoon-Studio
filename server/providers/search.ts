/** Reading an answer that cites web pages. */
import type { Findings, Source } from '../../src/ai/replies.ts';
import { ProviderError } from '../errors.ts';

/** Citations come with their details either directly or one level down, depending on the model's own service. */
const cited = (annotation: any) => (annotation?.type === 'url_citation' ? { ...annotation, ...annotation.url_citation } : undefined);

/** The text with the pages it cites marked as [1], [2] and so on. Only cited pages count as sources, not links the model wrote itself. */
export function readSearch(service: string, data: any): Findings {
  if (data?.error) throw new ProviderError(200, `${service} could not finish. It said: ${String(data.error.message ?? '').slice(0, 300)}`);
  if (data?.status === 'incomplete') throw new ProviderError(200, 'The model ran out of room before finishing its research. Try another model.');
  const sources: Source[] = [];
  const parts = (data?.output ?? []).filter((x: any) => x?.type === 'message').flatMap((x: any) => x.content ?? []).filter((x: any) => x?.type === 'output_text' && typeof x.text === 'string');
  const text = parts.map((part: any) => {
    const marks = new Map<number, Set<number>>();
    for (const annotation of part.annotations ?? []) {
      const { url, title, end_index: end } = cited(annotation) ?? {};
      if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || !URL.canParse(url)) continue;
      let n = sources.findIndex((s) => s.url === url);
      if (n < 0) n = sources.push({ url, title: String(title || new URL(url).hostname).slice(0, 300) }) - 1;
      const at = typeof end === 'number' && end > 0 && end <= part.text.length ? end : part.text.length;
      marks.set(at, (marks.get(at) ?? new Set()).add(n + 1));
    }
    return [...marks].sort(([a], [b]) => b - a).reduce((t, [at, ns]) => `${t.slice(0, at)}${[...ns].map((n) => ` [${n}]`).join('')}${t.slice(at)}`, part.text as string);
  }).join('\n').trim();
  if (!text) throw new ProviderError(200, `${service} sent an empty answer. Try again or pick another model.`);
  return { text, sources: sources.slice(0, 60) };
}
