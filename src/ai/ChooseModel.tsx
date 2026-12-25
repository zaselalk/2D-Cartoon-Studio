/** Choosing the model for one job, from wherever that job is about to be done. */
import { createContext, type ReactNode, useContext, useState } from 'react';
import { rememberWriter } from '../api';
import { Dialog } from '../Dialog';
import { type AiChoice, type AiJob, JOB_KINDS, type Project } from '../document/schema';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { chooseModels, demoChoice } from './choices';
import { needsOf } from './needs';
import { slowBefore } from './progress';
import { type Offers, useOffers } from './store';
import { type Candidate, inDollars, rank, type Stars, starsOf, suggest } from './suggest';
import type { AiState, ModelInfo } from './types';

export const JOBS: Record<AiJob, { title: string; about: string; /** Completes "a model for…". */ doing: string; /** What one request makes. */ each: string; later?: string }> = {
  researcher: { title: 'Researcher', about: 'Finds facts on the web and sorts your notes into facts', doing: 'finding facts', each: 'a subject', later: 'Needed for a cartoon about something real' },
  writer: { title: 'Writer', about: 'Writes the script', doing: 'writing the script', each: 'a script' },
  director: { title: 'Director', about: 'Turns it into scenes, moves and shots', doing: 'planning scenes', each: 'a storyboard' },
  translator: { title: 'Translator', about: 'Puts the lines into other languages', doing: 'translating', each: 'a language', later: 'Needed once you add a language' },
  voice: { title: 'Voice', about: 'Speaks the lines', doing: 'speaking the lines', each: 'for all the lines' },
  background: { title: 'Background artist', about: 'Paints the places', doing: 'painting backgrounds', each: 'a picture' },
  drawer: { title: 'Drawing artist', about: 'Draws things, hair, hats and tops, and changes them', doing: 'drawing things', each: 'a drawing', later: 'Needed once you add a thing' },
  illustrator: { title: 'Illustrator', about: 'Paints detailed things and full-screen pictures', doing: 'painting things and pictures', each: 'a picture', later: 'Needed once there is a detailed thing or a full-screen picture' },
};

/** Opens the models for a job, or all of the cartoon's when no job is named. */
export const OpenModels = createContext<((job?: AiJob) => void) | null>(null);

/** The same model, whatever else is set about it. */
export const sameModel = (a: AiChoice | undefined, b: AiChoice) => a?.connection === b.connection && a.model === b.model;

/** The name and service of a choice, as people know them. */
export function describeChoice(ai: AiState, offers: Offers, job: AiJob, choice: AiChoice): string {
  const connection = ai.connections.find((c) => c.id === choice.connection);
  if (!connection) return `${choice.model}, from a service that is not set up on this computer`;
  if (connection.builtIn) return 'the demo, which is not real AI';
  const model = offers.offers[JOB_KINDS[job]].find((o) => o.connection.id === choice.connection && o.model.id === choice.model)?.model;
  return `${model?.name ?? choice.model}, through ${connection.label}`;
}

export function setModel(open: OpenProject, job: AiJob, choice: AiChoice): void {
  open.update((p) => chooseModels(p, { [job]: choice }));
  if (job === 'writer') void rememberWriter(choice).catch(() => {});
}

/** A model for speech needs a voice too: the present one if it has that, or else its first. */
const withVoice = (job: AiJob, choice: AiChoice, model: ModelInfo | undefined, now: AiChoice | undefined): AiChoice => {
  if (job !== 'voice') return choice;
  const voice = !model?.voices || model.voices.some((v) => v.id === now?.voice) ? now?.voice : model.voices[0]?.id;
  return voice ? { ...choice, voice } : choice;
};

/** Services such as OpenRouter list hundreds; past the first few dozen, a name is quicker than scrolling. */
const SHOWN = 30;

export const hasOnlyDemo = (ai: AiState) => ai.connections.every((c) => c.builtIn);

/** Every model that can do a job, best first. One click chooses it and closes the list. */
export function ChooseModel({ open, project, ai, job, onClose, onAll, onServices }: {
  open: OpenProject; project: Project; ai: AiState; job: AiJob; onClose: () => void; onAll?: () => void; onServices: () => void;
}) {
  const [search, setSearch] = useState('');
  const offers = useOffers(ai.connections, JOB_KINDS[job]);
  const needs = needsOf(project);
  const { doing, each } = JOBS[job];
  const now = project.ai?.[job];
  const listed = offers.offers[JOB_KINDS[job]];
  const suggestion = suggest(job, needs, listed, 'value');
  const suggested = typeof suggestion === 'string' || offers.loading ? undefined : suggestion.choice;
  const real = ai.connections.filter((c) => !c.builtIn);
  const alone = real.length === 0;

  const choose = (choice: AiChoice, model?: ModelInfo) => {
    setModel(open, job, withVoice(job, choice, model, now));
    onClose();
  };

  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (c: Candidate) => {
    const text = `${c.offer.model.name} ${c.offer.model.id} ${c.offer.connection.label}`.toLowerCase();
    return words.every((w) => text.includes(w));
  };
  const choiceOf = (c: Candidate): AiChoice => ({ connection: c.offer.connection.id, model: c.offer.model.id });
  const all = rank(job, needs, listed);
  const able = all.filter((c) => c.cannot.length === 0);
  const top = all.find((c) => suggested && sameModel(suggested, choiceOf(c)));
  // Models that cannot do it turn up only when asked for by name, along with the reason.
  const found = words.length ? all.filter(matches) : [...(top ? [top] : []), ...able.filter((c) => c !== top)];
  const shown = found.slice(0, SHOWN);
  const hidden = all.length - able.length;

  return (
    <Dialog title={`Choose a model for ${doing}`} onClose={onClose}>
      <div className="choose-model">
        {alone
          ? <p className="note">Only the free demo is set up. Add an AI service to choose real models.</p>
          : <input type="search" aria-label="Search models" placeholder="Search by name" value={search} autoFocus spellCheck={false} onChange={(e) => setSearch(e.target.value)} />}
        {offers.errors.map((e) => <p key={e} className="bad" role="alert">{e}</p>)}
        <ul>
          {shown.map((c) => (
            <Row
              key={`${c.offer.connection.id}/${c.offer.model.id}`} name={c.offer.model.name} chosen={sameModel(now, choiceOf(c))} suggested={c === top}
              facts={[real.length > 1 && `Through ${c.offer.connection.label}`, c.usd === null ? 'price not known' : c.usd === 0 ? 'free' : `${inDollars(c.usd)} ${each}`, slowBefore(c.offer.took?.[job]).toLowerCase()]}
              rating={starsOf(job, needs, listed, c.offer.model)} warning={c.cannot[0] ?? c.beware[0]} onClick={() => choose(choiceOf(c), c.offer.model)}
            />
          ))}
          {/* Some services do not say which models they have, so a name can be used as typed. */}
          {!offers.loading && search.trim() && shown.length === 0 && real.map((c) => (
            <Row key={c.id} name={`Use “${search.trim()}”`} facts={[`Through ${c.label}`, 'not on its list']} onClick={() => choose({ connection: c.id, model: search.trim() })} />
          ))}
          {words.length === 0 && !offers.loading && (
            <Row name="Demo" chosen={now?.connection === 'demo'} facts={['Free and offline', 'not real AI: it gives the same sample whatever you ask']} onClick={() => choose(demoChoice(job))} />
          )}
        </ul>
        {offers.loading && <p className="note" role="status">Looking at your models…</p>}
        {!offers.loading && !alone && listed.length === 0 && <p className="note">Your services do not list any models for this. Type the name of one.</p>}
        {found.length > SHOWN && <p className="note">The first {SHOWN} of {found.length}. Search by name to find another.</p>}
        {hidden > 0 && words.length === 0 && <p className="note">{hidden} more cannot do this job. Search for one to see why.</p>}
        <footer className="buttons">
          {onAll && <button onClick={onAll}>All models of this cartoon</button>}
          <button onClick={onServices}>{alone ? 'Add an AI service' : 'AI services and keys'}</button>
        </footer>
      </div>
    </Dialog>
  );
}

function Row({ name, facts, rating, warning, chosen, suggested, onClick }: {
  name: string; facts: (string | false)[]; rating?: Stars; warning?: string; chosen?: boolean; suggested?: boolean; onClick: () => void;
}) {
  const text = facts.filter(Boolean).join(' · ');
  return (
    <li>
      <button className={chosen ? 'chosen' : ''} aria-current={chosen || undefined} onClick={onClick}>
        <span className="line"><b>{name}</b>{rating && <span className={rating.stars === null ? 'untested' : 'star'} title={rating.why}>{rating.stars === null ? 'not tested' : `★ ${rating.stars.toFixed(1)}`}</span>}{suggested && <em>Suggested: good value</em>}{chosen && <em className="now"><Icon name="check" />In use</em>}</span>
        <small>{text.replace(/^./, (c) => c.toUpperCase())}</small>
        {warning && <small className="beware">{warning}</small>}
      </button>
    </li>
  );
}

/** Whether a model still has to be chosen for a job. With only the demo set up there is nothing to choose. */
export const needsModel = (ai: AiState, project: Project, job: AiJob): boolean => !project.ai?.[job] && !hasOnlyDemo(ai);

/**
 * Shows the AI buttons once there is a model behind them. With real services set
 * up, the demo never steps in unasked: it would look as if a chosen model had failed.
 */
export function WithModel({ open, project, ai, job, children }: { open: OpenProject; project: Project; ai: AiState; job: AiJob; children: ReactNode }) {
  return needsModel(ai, project, job) ? <NoModel open={open} project={project} ai={ai} job={job} /> : children;
}

function NoModel({ open, project, ai, job }: { open: OpenProject; project: Project; ai: AiState; job: AiJob }) {
  const openModels = useContext(OpenModels);
  const offers = useOffers(ai.connections, JOB_KINDS[job]);
  const found = offers.loading ? null : suggest(job, needsOf(project), offers.offers[JOB_KINDS[job]], 'value');
  const best = found && typeof found !== 'string' ? found : null;
  const usd = best && rank(job, needsOf(project), offers.offers[JOB_KINDS[job]]).find((c) => sameModel(best.choice, { connection: c.offer.connection.id, model: c.offer.model.id }))?.usd;
  const price = typeof usd === 'number' && (usd === 0 ? 'free' : `${inDollars(usd)} ${JOBS[job].each}`);
  return (
    <div className="no-model">
      <p><b>Choose a model for {JOBS[job].doing}</b></p>
      {offers.loading ? <p className="note" role="status">Looking at your models…</p>
        : best ? <p className="note">Suggested: {describeChoice(ai, offers, job, best.choice)}{price && `, ${price}`}.</p>
          : <p className="note">{found as string}</p>}
      <div className="buttons">
        {best && <button type="button" className="primary" onClick={() => setModel(open, job, best.choice)}>Use it</button>}
        <button type="button" onClick={() => openModels?.(job)}>{best ? 'Choose another' : 'Choose a model'}</button>
      </div>
    </div>
  );
}
