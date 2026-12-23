import type { Asset, Project } from './document/schema';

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
export const assetUrl = (projectId: string, asset: Asset) => `/api/projects/${projectId}/assets/${asset.file}`;
