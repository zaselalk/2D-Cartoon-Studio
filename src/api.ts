import type { StoryInput, StoryReply, StoryTask } from './ai/replies';
import type { AiKind, AiResult, AiRunRequest, AiState, ConnectionInfo, ModelInfo } from './ai/types';
import type { AiChoice, AiJob, Asset, MouthShape, Project } from './document/schema';

export interface ProjectSummary {
  id: string;
  name: string;
  shape: Project['shape'];
  resolution: Project['resolution'];
  updatedAt: string;
}

export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, init);
  } catch {
    throw new ApiError('The studio server is not answering. Is "npm run dev" still running?', 0);
  }
  const body = await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(body?.error ?? `The studio server answered ${response.status}.`, response.status);
  return body as T;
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
export const setAiJob = (job: AiJob, choice: AiChoice) => call<object>(`/api/ai/jobs/${job}`, json('PUT', choice));
/** One sample request whose answer is only shown, not kept. */
export const tryAi = (request: AiRunRequest, signal: AbortSignal) => call<AiResult>('/api/ai/try', { ...json('POST', request), signal });

/** The same, but the sound or picture is stored with the project as soon as it arrives. */
export const runAi = (projectId: string, request: AiRunRequest, signal: AbortSignal) =>
  call<AiResult>(`/api/projects/${projectId}/ai`, { ...json('POST', request), signal });
export const askStory = <T extends StoryTask>(task: T, choice: AiChoice, input: StoryInput[T], signal: AbortSignal) =>
  call<{ value: StoryReply[T]; usd: number | null }>('/api/ai/story', { ...json('POST', { task, choice, input }), signal });
/** `cues` is null when lip-sync is not set up or found nothing. */
export const lipSync = (request: { language: string; text: string; wav: string }, signal: AbortSignal) =>
  call<{ cues: { t: number; shape: MouthShape }[] | null }>('/api/ai/lipsync', { ...json('POST', request), signal });

export const assetUrl = (projectId: string, asset: Asset) => `/api/projects/${projectId}/assets/${asset.file}`;
