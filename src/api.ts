import type { StoryInput, StoryReply, StoryTask } from './ai/replies';
import type { SampleOf } from './ai/samples';
import type { AiKind, AiResult, AiRunRequest, AiState, ConnectionInfo, FreeLeft, ModelInfo, Price, Progress, Refusal, TypicalUse, TypicalWait, UsageEntry } from './ai/types';
import type { AiChoice, Asset, MouthShape, Project } from './document/schema';
import type { LibraryEntry } from './library/items';

export interface ProjectSummary {
  id: string;
  name: string;
  shape: Project['shape'];
  resolution: Project['resolution'];
  updatedAt: string;
}

export class ApiError extends Error {
  /**
   * `reason` is set when other requests to the same service would fail too, and `waitMs` when it said how long to wait.
   * `held` is the connection whose limit on free requests the studio kept to by not sending it.
   */
  constructor(message: string, readonly status: number, readonly reason?: Refusal, readonly waitMs?: number, readonly held?: string) {
    super(message);
  }
}

async function reach(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await fetch(path, init);
  } catch {
    throw new ApiError('The studio server is not answering. Is "npm run dev" still running?', 0, 'unreachable');
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  return answerIn<T>(await reach(path, init));
}

async function answerIn<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(body?.error ?? `The studio server answered ${response.status}.`, response.status, body?.reason, body?.waitMs, body?.held);
  return body as T;
}

const LIVE = 'application/x-ndjson';
const watchers = new WeakMap<AbortSignal, (progress: Progress) => void>();
/** Hears how the answers to requests sent with this signal are coming along. */
export const watchProgress = (signal: AbortSignal, listener: (progress: Progress) => void) => { watchers.set(signal, listener); };

/** Like `call`, for answers that take a while. The server sends a line now and then, and the answer as the last one. */
async function callLive<T>(path: string, init: RequestInit & { signal: AbortSignal }): Promise<T> {
  const response = await reach(path, { ...init, headers: { ...init.headers, accept: LIVE } });
  if (response.headers.get('content-type') !== LIVE) return answerIn<T>(response);
  const stopped = () => new ApiError('The studio server stopped before the answer was complete. Is "npm run dev" still running?', 0);
  let rest = '';
  try {
    const reader = response.body!.pipeThrough(new TextDecoderStream()).getReader();
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      const lines = (rest + part.value).split('\n');
      rest = lines.pop()!;
      const progress = lines.length > 0 && JSON.parse(lines.at(-1)!).progress;
      if (progress) watchers.get(init.signal)?.(progress);
    }
  } catch {
    throw stopped();
  }
  const last = rest ? JSON.parse(rest) : null;
  if (last && 'done' in last) return last.done as T;
  if (last?.error) throw new ApiError(last.error, last.status, last.reason, last.waitMs, last.held);
  throw stopped();
}

const json = (method: string, body: unknown): RequestInit =>
  ({ method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const listProjects = () => call<ProjectSummary[]>('/api/projects');
export const loadProject = (id: string) => call<Project>(`/api/projects/${id}`);
export const createProject = (project: Project) => call<{ revision: number }>('/api/projects', json('POST', project));
export const saveProject = (project: Project) => call<{ revision: number }>(`/api/projects/${project.id}`, json('PUT', project));
export const removeProject = (id: string) => call<{ id: string }>(`/api/projects/${id}`, { method: 'DELETE' });
export const restoreProject = (id: string) => call<{ id: string }>(`/api/projects/${id}/restore`, { method: 'POST' });
export const duplicateProject = (id: string) => call<{ id: string }>(`/api/projects/${id}/duplicate`, { method: 'POST' });
/** Copies pictures of one cartoon or library item to another. */
export const takeAssets = (to: string, from: string, files: string[]) => call<object>(`/api/projects/${to}/take`, json('POST', { from, files }));
export const listLibrary = () => call<LibraryEntry[]>('/api/library');
export const saveExport = (blob: Blob, name: string) =>
  call<{ path: string }>(`/api/save-export?name=${encodeURIComponent(name)}`, {
    method: 'POST', headers: { 'content-type': 'video/mp4' }, body: blob,
  });
export const uploadAsset = (projectId: string, data: Blob, type: string) =>
  call<{ file: string }>(`/api/projects/${projectId}/assets`, { method: 'POST', headers: { 'content-type': type }, body: data });

export const loadAi = () => call<AiState>('/api/ai');
/** Adds a connection, or with an id changes one. Secrets left empty stay as they were. */
export const saveConnection = (connection: Pick<ConnectionInfo, 'provider' | 'label' | 'config'>, id?: string) =>
  call<ConnectionInfo>(`/api/ai/connections${id ? `/${id}` : ''}`, json(id ? 'PUT' : 'POST', connection));
export const removeConnection = (id: string) => call<object>(`/api/ai/connections/${id}`, { method: 'DELETE' });
export const testConnection = (id: string) => call<{ message: string }>(`/api/ai/connections/${id}/test`, { method: 'POST' });
export const listModels = (id: string, kind: AiKind) => call<ModelInfo[]>(`/api/ai/connections/${id}/models?kind=${kind}`);
/** Free requests left today, or null for a service without such a limit. `fresh` asks the service again even if that was just done. */
export const loadFreeLeft = (id: string, fresh: boolean) => call<{ left: FreeLeft | null }>(`/api/ai/connections/${id}/free${fresh ? '?fresh' : ''}`);
/** Stops holding back free requests for the rest of the day. */
export const sendAnyway = (id: string) => call<object>(`/api/ai/connections/${id}/send-anyway`, { method: 'POST' });
export const rememberWriter = (choice: AiChoice) => call<object>('/api/ai/last-writer', json('PUT', choice));
/** Every AI request that may have cost something, or only those for one cartoon. */
export const loadUsage = (projectId?: string) => call<UsageEntry[]>(`/api/ai/usage${projectId ? `?project=${projectId}` : ''}`);
/** What requests like this one came to before. */
export const loadTypical = () => call<TypicalUse>('/api/ai/typical');
/** How long they took. */
export const loadWaits = () => call<TypicalWait>('/api/ai/waits');

/** Turns searching the library by meaning on, which first reads all of it, or with null off. */
export const chooseMatcher = (choice: AiChoice | null) => call<object>('/api/ai/matcher', json('PUT', { choice }));

const onUsed = new Set<() => void>();
/** Calls back after each AI request, whether or not it worked. Returns a function that stops it. */
export const whenAiUsed = (listener: () => void) => { onUsed.add(listener); return () => { onUsed.delete(listener); }; };
const used = () => onUsed.forEach((l) => l());
const callAi = <T>(path: string, request: unknown, signal: AbortSignal) => call<T>(path, { ...json('POST', request), signal }).finally(used);

/** The library by how close it comes to some words, or null when it is only searched by words. */
export const matchLibrary = (words: string, signal: AbortSignal) => callAi<{ ids: string[] | null }>('/api/ai/match', { words }, signal);

/** One sample request whose answer is only shown, not kept. */
export const tryAi = (request: AiRunRequest, signal: AbortSignal) => callAi<AiResult>('/api/ai/try', request, signal);

/** A voice saying a sentence. Made once for each voice and language, and free from then on. */
export const hearVoice = (choice: AiChoice, language: string, signal: AbortSignal) => callAi<{ type: string; data: string } & Price>('/api/ai/sample', { choice, language }, signal);
export const listSamples = () => call<SampleOf[]>('/api/ai/samples');

/** The same, but the sound or picture is stored with the project as soon as it arrives. */
export const runAi = (projectId: string, request: AiRunRequest, signal: AbortSignal) =>
  callAi<AiResult>(`/api/projects/${projectId}/ai`, request, signal);
export const askStory = <T extends StoryTask>(projectId: string, task: T, choice: AiChoice, input: StoryInput[T], signal: AbortSignal) =>
  callLive<{ value: StoryReply[T] } & Price>(`/api/ai/story?project=${projectId}`, { ...json('POST', { task, choice, input }), signal }).finally(used);
/** `cues` is null when lip-sync is not set up or found nothing. */
export const lipSync = (request: { language: string; text: string; wav: string }, signal: AbortSignal) =>
  call<{ cues: { t: number; shape: MouthShape }[] | null }>('/api/ai/lipsync', { ...json('POST', request), signal });

export const assetUrl = (projectId: string, asset: Asset) => `/api/projects/${projectId}/assets/${asset.file}`;
