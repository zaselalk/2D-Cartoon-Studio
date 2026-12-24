/** Lets a large library be searched by what things mean. Off until the user turns it on, because each search asks an AI service. */
import { useState } from 'react';
import { chooseMatcher } from '../api';
import { refreshAi, useAi } from '../ai/store';
import type { AiState, ConnectionInfo } from '../ai/types';
import { WaitButton } from '../Busy';
import { MANY } from './items';

const modelOf = (ai: AiState, c: ConnectionInfo): string | undefined => (c.builtIn ? 'demo' : ai.providers.find((p) => p.id === c.provider)?.embeds);

export function Meaning({ count }: { count: number }) {
  const { value: ai } = useAi();
  const able = ai?.connections.filter((c) => modelOf(ai, c)) ?? [];
  const [picked, setPicked] = useState('');
  const [typed, setTyped] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  if (!ai || (count < MANY && !ai.matcher)) return null;
  const connection = able.find((c) => c.id === picked) ?? able[0];
  const model = (connection.builtIn ? null : typed) ?? modelOf(ai, connection)!;
  const choose = async (choice: AiState['matcher'] | null) => {
    setBusy(true);
    setProblem('');
    try {
      await chooseMatcher(choice ?? null);
      await refreshAi();
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy(false);
    }
  };
  const on = ai.matcher;
  const used = on && ai.connections.find((c) => c.id === on.connection);
  const service = used?.builtIn ? 'Demo, not real AI' : `${used?.label ?? 'A service that is no longer set up'}, ${on?.model}`;
  return (
    <details className="meaning">
      <summary>Search by meaning{on ? ': on' : ''}</summary>
      {on ? (
        <>
          <p className="note">{service}. The writer’s list of what fits a story is made this way too. Changed and new items are read when something is searched for.{count < MANY ? ` With fewer than ${MANY} items, words are enough and nothing is sent.` : ''}</p>
          <WaitButton waiting={busy} onClick={() => void choose(null)}>Turn it off</WaitButton>
        </>
      ) : (
        <>
          <p className="note">Finds “vehicle” when an item says “bus”. The names and descriptions of all {count} items are sent to the service once, then what you search for each time. Services charge for this. What it cost is under AI usage.</p>
          <div className="buttons">
            <select aria-label="Service" value={connection.id} disabled={busy} onChange={(e) => { setPicked(e.target.value); setTyped(null); }}>
              {able.map((c) => <option key={c.id} value={c.id}>{c.builtIn ? 'Demo, not real AI' : c.label}</option>)}
            </select>
            {!connection.builtIn && <input aria-label="Model" title="A model for “embeddings”" value={model} disabled={busy} onChange={(e) => setTyped(e.target.value)} />}
            <WaitButton waiting={busy} disabled={!model.trim()} onClick={() => void choose({ connection: connection.id, model: model.trim() })}>Read the library and turn it on</WaitButton>
          </div>
        </>
      )}
      {problem && <p className="bad" role="alert">{problem}</p>}
    </details>
  );
}
