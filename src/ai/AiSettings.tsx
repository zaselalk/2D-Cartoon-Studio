import { useState } from 'react';
import { removeConnection, saveConnection, testConnection } from '../api';
import { WaitButton } from '../Busy';
import { Dialog } from '../Dialog';
import { sayLeft } from './FreeLeft';
import { clock } from './progress';
import { checkFree, forgetModels, refreshAi, useAi } from './store';
import type { AiState, ConnectionInfo, ProviderInfo } from './types';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Connections to AI services. Which models do the work is chosen in each cartoon. */
export function AiSettings({ onClose }: { onClose: () => void }) {
  const { value: ai, error } = useAi();
  const [editing, setEditing] = useState<ConnectionInfo | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const edit = (what: ConnectionInfo | 'new') => { setNotice(''); setEditing(what); };
  const done = (saved?: string) => { setNotice(saved ?? ''); setEditing(null); };
  return (
    <Dialog title="AI services" onClose={onClose} wide>
      {error && <p className="bad" role="alert">{error}</p>}
      {ai && (
        <>
          <section className="services">
            <p className="note">These are for all your cartoons and stay on this computer. Each cartoon chooses its own models from them.</p>
            <ul>
              {ai.connections.map((c) => (editing !== 'new' && editing?.id === c.id
                ? <li key={c.id}><ConnectionForm ai={ai} old={c} onDone={done} /></li>
                : <Connection key={c.id} ai={ai} connection={c} onEdit={() => edit(c)} />))}
            </ul>
            {editing === 'new'
              ? <ConnectionForm ai={ai} onDone={done} />
              : <div className="buttons"><button className={ai.connections.length === 1 ? 'primary' : ''} onClick={() => edit('new')}>Add a service</button></div>}
            {notice && <p className="good" role="status">{notice}</p>}
          </section>
        </>
      )}
      {!ai && !error && <p className="note">Loading…</p>}
    </Dialog>
  );
}

// --- Services ----------------------------------------------------------------

function Connection({ ai, connection, onEdit }: { ai: AiState; connection: ConnectionInfo; onEdit: () => void }) {
  const [state, setState] = useState<{ busy?: boolean; ok?: string; bad?: string }>({});
  const [removing, setRemoving] = useState(false);
  const [checking, setChecking] = useState(false);
  const provider = ai.providers.find((p) => p.id === connection.provider);
  const secrets = provider?.fields.filter((f) => f.kind === 'secret') ?? [];
  const about = connection.builtIn ? 'Offline and free. Gives stand-in answers, not real AI.'
    : [connection.config.baseUrl, ...secrets.map((f) => (connection.secrets[f.key] ? `${f.label} saved` : `no ${f.label}`))].filter(Boolean).join(' · ');

  const test = async () => {
    setState({ busy: true });
    try {
      setState({ ok: (await testConnection(connection.id)).message });
    } catch (error) {
      setState({ bad: message(error) });
    }
  };
  const checkLimit = async () => {
    setChecking(true);
    setState({});
    try {
      const left = await checkFree(connection.id, true);
      setState(!left ? { ok: 'This service has no limit on free requests that the studio knows of.' }
        : left.remaining > 0 ? { ok: `${sayLeft(left)}. The count starts again at ${clock(left.resetsAt)}. No more than ${left.perMinute} can be sent in a minute.` }
          : { bad: `${sayLeft(left)}.` });
    } catch (error) {
      setState({ bad: message(error) });
    }
    setChecking(false);
  };
  const remove = async () => {
    setState({ busy: true });
    try {
      await removeConnection(connection.id);
      forgetModels(connection.id);
      await refreshAi();
    } catch (error) {
      setState({ bad: message(error) });
    }
  };
  return (
    <li>
      <span className="about"><b>{connection.label}</b><small>{about}</small></span>
      {!connection.builtIn && (removing ? (
        <span className="buttons">
          <WaitButton waiting={!!state.busy} className="danger" onClick={remove}>Remove it and its key</WaitButton>
          <button onClick={() => setRemoving(false)}>Keep</button>
        </span>
      ) : (
        <span className="buttons">
          <WaitButton waiting={!!state.busy} onClick={test} title="Free: checks the address and key only">Test</WaitButton>
          {provider?.limitsFree && <WaitButton waiting={checking} onClick={checkLimit} title="Free: asks how many requests to free models you have left today">Free limit</WaitButton>}
          <button onClick={onEdit}>Edit</button>
          <button className="danger" onClick={() => setRemoving(true)}>Remove</button>
        </span>
      ))}
      {removing && <p className="note">Cartoons that use its models will ask you to choose others.</p>}
      {state.ok && <p className="good" role="status">{state.ok}</p>}
      {state.bad && <p className="bad" role="alert">{state.bad}</p>}
    </li>
  );
}

function ConnectionForm({ ai, old, onDone }: { ai: AiState; old?: ConnectionInfo; onDone: (saved?: string) => void }) {
  const [provider, setProvider] = useState<ProviderInfo>(() => ai.providers.find((p) => p.id === old?.provider) ?? ai.providers[0]);
  const [label, setLabel] = useState(old?.label ?? '');
  const [config, setConfig] = useState<Record<string, string>>(old?.config ?? {});
  const [preset, setPreset] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  /** Set once saved, when the test that follows did not pass. */
  const [savedId, setSavedId] = useState(old?.id);
  const usual = preset || provider.label;

  const save = async () => {
    setBusy(true);
    setError('');
    try {
      const saved = await saveConnection({ provider: provider.id, label: label.trim() || usual, config }, savedId);
      setSavedId(saved.id);
      forgetModels(saved.id);
      let found: string;
      try {
        ({ message: found } = await testConnection(saved.id));
      } catch (reason) {
        await refreshAi();
        setError(`Saved, but it does not work yet. ${message(reason)}`);
        return;
      }
      await refreshAi();
      onDone(`${found}${old ? '' : ' Your cartoons can now choose its models.'}`);
    } catch (reason) {
      setError(message(reason));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form className="service-form" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {!savedId && (
        <fieldset className="starts">
          {ai.providers.map((p) => (
            <label key={p.id} className="pick">
              <input
                type="radio" name="provider" checked={provider === p}
                onChange={() => { setProvider(p); setConfig({}); setPreset(''); setError(''); }}
              />
              <b>{p.label}</b><small>{p.about}</small>
            </label>
          ))}
        </fieldset>
      )}
      {!savedId && provider.presets && (
        <label className="f">
          <span>Which one</span>
          <select
            value={preset}
            onChange={(e) => {
              setPreset(e.target.value);
              setConfig((c) => ({ ...c, ...(provider.presets!.find((p) => p.label === e.target.value)?.config ?? { baseUrl: '' }) }));
            }}
          >
            <option value="">Another address</option>
            {provider.presets.map((p) => <option key={p.label}>{p.label}</option>)}
          </select>
        </label>
      )}
      {provider.fields.map((f) => (
        <label key={f.key} className="f">
          <span>{f.label}{!f.required && ' (optional)'}</span>
          <input
            type={f.kind === 'secret' ? 'password' : 'text'} autoComplete={f.kind === 'secret' ? 'new-password' : 'off'} spellCheck={false} maxLength={2000}
            required={f.required && !(f.kind === 'secret' && savedId)}
            placeholder={f.kind === 'secret' && old?.secrets[f.key] ? 'Saved. Type a new one to replace it.' : f.placeholder}
            value={config[f.key] ?? ''} onChange={(e) => { const { value } = e.target; setConfig((c) => ({ ...c, [f.key]: value })); }}
          />
          {f.help && <small>{f.help}</small>}
        </label>
      ))}
      <label className="f">
        <span>Name in the studio</span>
        <input type="text" value={label} placeholder={usual} maxLength={80} onChange={(e) => setLabel(e.target.value)} />
      </label>
      {provider.fields.some((f) => f.kind === 'secret') && (
        <p className="note">Keys stay in a plain text file in your Windows user folder. They are never put in a cartoon or shown here again.</p>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <div className="buttons">
        <WaitButton waiting={busy} className="primary">Save and test</WaitButton>
        <button type="button" onClick={() => onDone()}>{savedId && !old ? 'Close' : 'Cancel'}</button>
      </div>
    </form>
  );
}
