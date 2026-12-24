import { useEffect, useState } from 'react';
import { tryAi } from '../api';
import { WaitButton } from '../Busy';
import { type AiChoice, type AiJob, JOB_KINDS } from '../document/schema';
import { DrawingView } from '../DrawingView';
import { Combobox } from './Combobox';
import { useModels } from './store';
import type { AiResult, AiState, Price } from './types';
import { exactDollars } from './usage';

/** Chooses a service, a model and, for speech, a voice, and tries them out. Only passes on complete choices. */
export function ModelPicker({ ai, job, value, sample, onChange }: {
  ai: AiState; job: AiJob; value: AiChoice; sample?: string; onChange: (choice: AiChoice) => void;
}) {
  /** A choice still missing its model. */
  const [partial, setPartial] = useState<string | null>(null);
  const kind = JOB_KINDS[job];
  const connection = partial ?? value.connection;
  const model = partial === null ? value.model : '';
  const known = ai.connections.some((c) => c.id === connection);
  const { value: models, error } = useModels(known ? connection : undefined, kind);
  const info = models?.find((m) => m.id === model);

  const pickModel = (id: string, from = connection) => {
    const voices = models?.find((m) => m.id === id)?.voices;
    const voice = kind !== 'speech' ? undefined : !voices || (value.voice && voices.some((v) => v.id === value.voice)) ? value.voice : voices[0]?.id;
    setPartial(null);
    onChange({ connection: from, model: id, ...(voice ? { voice } : {}) });
  };

  return (
    <>
      <div className="model-picker">
        <select
          aria-label="Service" value={known ? connection : ''}
          onChange={(e) => {
            const next = ai.connections.find((c) => c.id === e.target.value);
            if (next?.builtIn) {
              setPartial(null);
              onChange({ connection: next.id, model: 'demo', ...(kind === 'speech' ? { voice: 'middle' } : {}) });
            } else if (next) setPartial(next.id === value.connection ? null : next.id);
          }}
        >
          {!known && <option value="">Removed service</option>}
          {ai.connections.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </select>
        <Combobox
          key={connection} label="Model" value={model} placeholder={models || error ? 'Choose a model' : 'Loading models…'}
          options={(models ?? []).map((m) => ({
            id: m.id, label: m.name, note: [m.price, m.wordTimes && kind === 'speech' && 'gives word timing'].filter(Boolean).join(', '),
          }))}
          onPick={pickModel}
        />
        {kind === 'speech' && model && (
          <Combobox
            key={`${connection}/${model}`} label="Voice" value={value.voice ?? ''} placeholder={info?.voices ? 'Choose a voice' : 'Voice name'}
            options={(info?.voices ?? []).map((v) => ({ id: v.id, label: v.name ?? v.id, note: v.note }))}
            onPick={(voice) => onChange({ ...value, voice })}
          />
        )}
        {!known && <p className="bad">This service is not set up on this computer. Pick another, or add it under AI services.</p>}
        {partial !== null && <p className="note">Choose a model to finish.</p>}
        {error && <p className="bad">{error}</p>}
      </div>
      {partial === null && <TryIt ai={ai} job={job} choice={value} input={sample} />}
    </>
  );
}

const cost = ({ usd, estimated }: Price) => (usd === null ? 'The price of this is not known.' : usd === 0 ? 'Free.' : estimated ? `About ${exactDollars(usd)} at list price.` : `Cost ${exactDollars(usd)}.`);

/** Runs one small sample request, so a choice can be heard or seen before relying on it. */
export function TryIt({ ai, job, choice, input }: { ai: AiState; job: AiJob; choice: AiChoice; input?: string }) {
  const [running, setRunning] = useState<AbortController | null>(null);
  const [result, setResult] = useState<AiResult | null>(null);
  const [error, setError] = useState('');
  const connection = ai.connections.find((c) => c.id === choice.connection);
  const picked = JSON.stringify([choice, input]);

  // An answer from an earlier choice says nothing about this one.
  useEffect(() => { setResult(null); setError(''); }, [picked]);
  useEffect(() => () => running?.abort(), [running]);

  const run = async () => {
    const stop = new AbortController();
    setRunning(stop);
    setResult(null);
    setError('');
    try {
      const answer = await tryAi({ job, choice, input }, stop.signal);
      if (!stop.signal.aborted) setResult(answer);
    } catch (reason) {
      if (!stop.signal.aborted) setError(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setRunning((now) => (now === stop ? null : now));
    }
  };

  return (
    <div className="try">
      <WaitButton waiting={!!running} onClick={run} disabled={!connection} title={connection?.builtIn ? 'Free' : 'Sends one small request, which your service may charge for'}>Try it</WaitButton>
      {running && <button className="quiet" onClick={() => { running.abort(); setRunning(null); }}>Cancel</button>}
      {running && <span className="note" role="status">Waiting for {connection?.label}…</span>}
      {error && <p className="bad" role="alert">{error}</p>}
      {result && (
        <div className="result" role="status">
          {result.kind === 'text' && <p>“{result.text}”</p>}
          {result.kind === 'drawing' && <span className="sample-drawing"><DrawingView drawing={result.drawing} label="Sample drawing" /></span>}
          {result.kind === 'speech' && <audio controls autoPlay src={`data:${result.type};base64,${result.data}`} />}
          {result.kind === 'image' && <img className={job === 'background' ? '' : 'see-through'} src={`data:${result.type};base64,${result.data}`} alt="Sample picture" />}
          <small>{cost(result)}</small>
        </div>
      )}
    </div>
  );
}
