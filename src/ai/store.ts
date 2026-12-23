/** The page's copy of the AI settings, shared by everything that shows them. */
import { useEffect, useSyncExternalStore } from 'react';
import { listModels, loadAi } from '../api';
import type { AiKind, AiState, ModelInfo } from './types';

interface Loaded<T> { value?: T; error?: string }
const LOADING: Loaded<never> = {};

let settings: Loaded<AiState> = LOADING;
const models = new Map<string, Loaded<ModelInfo[]>>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
const tell = () => listeners.forEach((l) => l());
const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Reads the settings again, after a change or when a screen that shows them opens. */
export async function refreshAi(): Promise<void> {
  try {
    settings = { value: await loadAi() };
  } catch (error) {
    settings = { ...settings, error: message(error) };
  }
  tell();
}

/** Call after a connection changes: it may now offer other models. */
export function forgetModels(connection: string): void {
  for (const key of models.keys()) if (key.startsWith(`${connection}/`)) models.delete(key);
  tell();
}

export function useAi(): Loaded<AiState> {
  const state = useSyncExternalStore(subscribe, () => settings);
  useEffect(() => { void refreshAi(); }, []);
  return state;
}

/** The models a connection offers. Loaded once and kept; asking for the list costs nothing. */
export function useModels(connection: string | undefined, kind: AiKind): Loaded<ModelInfo[]> {
  const key = `${connection}/${kind}`;
  const state = useSyncExternalStore(subscribe, () => models.get(key));
  useEffect(() => {
    if (!connection || models.has(key)) return;
    models.set(key, LOADING);
    const put = (result: Loaded<ModelInfo[]>) => {
      // A list asked for before the connection changed is no longer wanted.
      if (!models.has(key)) return;
      models.set(key, result);
      tell();
    };
    listModels(connection, kind).then((value) => put({ value }), (error) => put({ error: message(error) }));
  }, [connection, kind, key, state]);
  return state ?? LOADING;
}
