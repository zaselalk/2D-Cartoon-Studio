import { useState } from 'react';
import { removeConnection, saveConnection, setAiJob, testConnection } from '../api';
import { Dialog } from '../Dialog';
import { AI_JOBS, type AiChoice, type AiJob, type Project } from '../document/schema';
import type { OpenProject } from '../projectStore';
import { ModelPicker } from './ModelPicker';
import { forgetModels, refreshAi, useAi } from './store';
import type { AiState, ConnectionInfo, ProviderInfo } from './types';

const JOBS: Record<AiJob, [string, string]> = {
  writer: ['Writer', 'Writes the script'],
  director: ['Director', 'Turns it into scenes, moves and shots'],
  translator: ['Translator', 'Puts lines into other languages'],
  voice: ['Voice', 'Speaks the lines'],
  background: ['Background artist', 'Paints the places'],
};

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** Connections to AI services, and which model does which job. */
export function AiSettings({ open, project, onClose }: { open?: OpenProject; project?: Project; onClose: () => void }) {
  const { value: ai, error } = useAi();
  const [editing, setEditing] = useState<ConnectionInfo | 'new' | null>(null);
  const [notice, setNotice] = useState('');
  const edit = (what: ConnectionInfo | 'new') => { setNotice(''); setEditing(what); };
  const done = (saved?: string) => { setNotice(saved ?? ''); setEditing(null); };
  return (
    <Dialog title="AI settings" onClose={onClose} wide>
      {error && <p className="bad" role="alert">{error}</p>}
      {ai && (
        <>
          <section className="services">
            <h3>Services</h3>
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
          <Jobs ai={ai} open={open} project={project} />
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
  const provider = ai.providers.find((p) => p.id === connection.provider);
  const secrets = provider?.fields.filter((f) => f.kind === 'secret') ?? [];
  const about = connection.builtIn ? 'Offline and free. Gives stand-in answers, not real AI.'
    : [connection.config.baseUrl, ...secrets.map((f) => (connection.secrets[f.key] ? `${f.label} saved` : `no ${f.label}`))].filter(Boolean).join(' · ');
  const uses = AI_JOBS.filter((j) => ai.jobs[j].connection === connection.id).length;

  const test = async () => {
    setState({ busy: true });
    try {
      setState({ ok: (await testConnection(connection.id)).message });
    } catch (error) {
      setState({ bad: message(error) });
    }
  };
  const remove = async () => {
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
          <button className="danger" onClick={remove}>Remove it and its key</button>
          <button onClick={() => setRemoving(false)}>Keep</button>
        </span>
      ) : (
        <span className="buttons">
          <button onClick={test} disabled={state.busy} title="Free: checks the address and key only">{state.busy ? 'Testing…' : 'Test'}</button>
          <button onClick={onEdit}>Edit</button>
          <button className="danger" onClick={() => setRemoving(true)}>Remove</button>
        </span>
      ))}
      {removing && uses > 0 && <p className="note">{uses === 1 ? 'One job uses' : `${uses} jobs use`} this and will go back to the demo.</p>}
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
      onDone(`${found}${old ? '' : ' Now choose its models for the jobs below.'}`);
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
        <button className="primary" disabled={busy}>{busy ? 'Checking…' : 'Save and test'}</button>
        <button type="button" onClick={() => onDone()}>{savedId && !old ? 'Close' : 'Cancel'}</button>
      </div>
    </form>
  );
}

// --- Jobs --------------------------------------------------------------------

function Jobs({ ai, open, project }: { ai: AiState; open?: OpenProject; project?: Project }) {
  const [here, setHere] = useState(!!project?.ai && Object.keys(project.ai).length > 0);
  const [error, setError] = useState('');
  const own = here ? project?.ai : undefined;

  const change = async (job: AiJob, choice: AiChoice | undefined) => {
    setError('');
    if (here && open) {
      open.update((p) => {
        const { [job]: _, ...rest } = p.ai ?? {};
        return { ...p, ai: choice ? { ...rest, [job]: choice } : rest };
      });
    } else if (choice) {
      try {
        await setAiJob(job, choice);
      } catch (reason) {
        setError(message(reason));
      }
      await refreshAi();
    }
  };

  return (
    <section className="jobs">
      <h3>Who does what</h3>
      {project && (
        <fieldset className="scope">
          <label><input type="radio" name="scope" checked={!here} onChange={() => setHere(false)} />All cartoons</label>
          <label><input type="radio" name="scope" checked={here} onChange={() => setHere(true)} />Only this cartoon</label>
        </fieldset>
      )}
      {error && <p className="bad" role="alert">{error}</p>}
      <ul>
        {AI_JOBS.map((job) => {
          const usual = ai.jobs[job];
          const choice = own?.[job] ?? usual;
          const follows = here && !own?.[job];
          return (
            <li key={job}>
              <span className="about"><b>{JOBS[job][0]}</b><small>{JOBS[job][1]}</small></span>
              <div className="job">
                {here && (
                  <label className="toggle">
                    <input type="checkbox" checked={follows} onChange={(e) => change(job, e.target.checked ? undefined : usual)} />
                    Same as all cartoons
                  </label>
                )}
                {!follows && <ModelPicker key={String(here)} ai={ai} job={job} value={choice} onChange={(next) => change(job, next)} />}
              </div>
            </li>
          );
        })}
      </ul>
      <p className="note">Try it sends one small sample. Services other than the demo may charge for it.</p>
    </section>
  );
}
