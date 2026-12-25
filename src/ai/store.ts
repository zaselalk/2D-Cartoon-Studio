/** The page's copy of the AI settings, shared by everything that shows them. */
import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { listModels, loadAi, loadFreeLeft, loadTypical, loadWaits, whenAiUsed } from '../api';
import { AI_JOBS, type AiJob } from '../document/schema';
import type { Offer } from './suggest';
import type { AiKind, AiState, ConnectionInfo, FreeLeft, ModelInfo, TypicalUse, TypicalWait } from './types';

interface Loaded<T> { value?: T; error?: string }
const LOADING: Loaded<never> = {};
const KINDS: AiKind[] = ['text', 'speech', 'image'];

let settings: Loaded<AiState> = LOADING;
const models = new Map<string, Loaded<ModelInfo[]>>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => { listeners.add(listener); return () => listeners.delete(listener); };
let changes = 0;
const tell = () => { changes += 1; listeners.forEach((l) => l()); };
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
  free.delete(connection);
  tell();
}

export function useAi(): Loaded<AiState> {
  const state = useSyncExternalStore(subscribe, () => settings);
  useEffect(() => { void refreshAi(); }, []);
  return state;
}

const load = (connection: string, kind: AiKind) => {
  const key = `${connection}/${kind}`;
  if (models.has(key)) return;
  const waiting: Loaded<ModelInfo[]> = {};
  models.set(key, waiting);
  const put = (result: Loaded<ModelInfo[]>) => {
    // A list asked for before the connection changed is no longer wanted.
    if (models.get(key) !== waiting) return;
    models.set(key, result);
    tell();
  };
  listModels(connection, kind).then((value) => put({ value }), (error) => put({ error: message(error) }));
};

/** The models a connection offers. Loaded once and kept; asking for the list costs nothing. */
export function useModels(connection: string | undefined, kind: AiKind): Loaded<ModelInfo[]> {
  const key = `${connection}/${kind}`;
  const state = useSyncExternalStore(subscribe, () => models.get(key));
  useEffect(() => { if (connection) load(connection, kind); }, [connection, kind, state]);
  return state ?? LOADING;
}

/** What requests came to before. Without it, costs are guessed, so a failure to load it is no trouble. */
let typical: TypicalUse | null = null;
let waits: TypicalWait = {};
const readTypical = () => Promise.all([loadTypical(), loadWaits().catch(() => ({}))]).then(([uses, times]) => { typical = uses; waits = times; tell(); }, () => {});
function needTypical(): void {
  if (typical) return;
  typical = {};
  void readTypical();
  whenAiUsed(() => void readTypical());
}
const ofModel = (known: Record<string, Record<string, number>> | null, model: string): Partial<Record<AiJob, number>> =>
  Object.fromEntries(AI_JOBS.flatMap((job) => { const n = known?.[job]?.[model]; return n === undefined ? [] : [[job, n]]; }));

/** Free requests left today, by connection. Kept up to date for those that have been shown. */
const free = new Map<string, FreeLeft | null>();
export async function checkFree(connection: string, fresh = false): Promise<FreeLeft | null> {
  const { left } = await loadFreeLeft(connection, fresh);
  free.set(connection, left);
  tell();
  return left;
}
let following = false;
export function useFreeLeft(connection: string | undefined): FreeLeft | null {
  const left = useSyncExternalStore(subscribe, () => (connection === undefined ? undefined : free.get(connection)));
  useEffect(() => {
    if (connection === undefined) return;
    // Not knowing it is no trouble: the server looks again before it sends anything.
    void checkFree(connection).catch(() => {});
    if (following) return;
    following = true;
    whenAiUsed(() => { for (const id of free.keys()) void checkFree(id).catch(() => {}); });
  }, [connection]);
  return left ?? null;
}

export interface Offers { offers: Record<AiKind, Offer[]>; loading: boolean; errors: string[] }

/** Everything the connected services offer, or only one kind of it, for choosing between them. */
export function useOffers(connections: ConnectionInfo[], only?: AiKind): Offers {
  // The number only says that something has arrived; the lists themselves are read below.
  const change = useSyncExternalStore(subscribe, () => changes);
  const real = connections.filter((c) => !c.builtIn);
  useEffect(needTypical, []);
  useEffect(() => { for (const c of real) for (const kind of only ? [only] : KINDS) load(c.id, kind); });
  return useMemo(() => {
    const listed = real.flatMap((connection) => (only ? [only] : KINDS).map((kind) => ({ connection, kind, list: models.get(`${connection.id}/${kind}`) ?? LOADING })));
    const of = (kind: AiKind) => listed.filter((x) => x.kind === kind).flatMap(({ connection, list }) => (list.value ?? []).map((model): Offer => ({ connection, model, usual: ofModel(typical, model.id), took: ofModel(waits, model.id) })));
    return {
      offers: { text: of('text'), speech: of('speech'), image: of('image') },
      loading: listed.some(({ list }) => !list.value && !list.error),
      errors: [...new Set(listed.flatMap(({ connection, list }) => (list.error ? [`${connection.label}: ${list.error}`] : [])))],
    };
  }, [change, connections, only]);
}
