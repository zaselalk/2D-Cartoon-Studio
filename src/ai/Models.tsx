/** Which model does which job in this cartoon, with suggestions worked out from what the cartoon needs. */
import { type ReactNode, useContext, useState } from 'react';
import { rememberWriter } from '../api';
import { Dialog } from '../Dialog';
import { updateElement } from '../document/edit';
import { AI_JOBS, type AiChoice, type AiJob, type Art, type ElementOf, JOB_KINDS, type Project } from '../document/schema';
import { keepScripted } from '../document/storyboard';
import { speakersOf } from '../elements';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { AiSettings } from './AiSettings';
import { chooseModels, choiceFor, demoChoice } from './choices';
import { ChooseModel, describeChoice, JOBS, OpenModels, sameModel as same, setModel } from './ChooseModel';
import { Combobox } from './Combobox';
import { languageName } from './languages';
import { TryIt } from './ModelPicker';
import { artOf, type Needs, needsOf, suggestedArt, thingsToMake } from './needs';
import { type Offers, useAi, useOffers } from './store';
import { type Aim, AIMS, fitOf, inDollars, isNeeded, list, plural, suggest, type Suggestion } from './suggest';
import type { AiState } from './types';

export function Models({ open, project, ai, onServices }: { open: OpenProject; project: Project; ai: AiState; onServices: () => void }) {
  const [aim, setAim] = useState<Aim>('value');
  const offers = useOffers(ai.connections);
  const needs = needsOf(project);
  const alone = ai.connections.every((c) => c.builtIn);
  const found = AI_JOBS.map((job) => ({ job, needed: isNeeded(job, needs), suggestion: suggest(job, needs, offers.offers[JOB_KINDS[job]], aim) }));
  const usable = found.flatMap(({ job, needed, suggestion }) => (typeof suggestion === 'string' ? [] : [{ job, needed, suggestion }]));
  const allUsed = usable.length > 0 && usable.every(({ job, suggestion }) => same(project.ai?.[job], suggestion.choice));
  const counted = usable.filter((x) => x.needed);
  const total = counted.reduce((sum, x) => sum + (x.suggestion.usd ?? 0), 0);
  const unpriced = counted.filter((x) => x.suggestion.usd === null).map((x) => JOBS[x.job].title.toLowerCase());

  const [picking, setPicking] = useState<AiJob | null>(null);
  const card = ({ job, needed, suggestion }: (typeof found)[number]) => (
    <JobCard
      key={job} job={job} project={project} ai={ai} offers={offers} needs={needs} needed={needed}
      suggestion={alone || offers.loading ? null : suggestion} onChoose={(choice) => setModel(open, job, choice)} onPick={() => setPicking(job)}
    />
  );
  const later = found.filter((x) => !x.needed);
  const useAll = () => {
    open.update((p) => chooseModels(p, Object.fromEntries(usable.map(({ job, suggestion }) => {
      const now = p.ai?.[job];
      // A model that is already chosen keeps the voice picked for it.
      return [job, now && same(now, suggestion.choice) ? now : suggestion.choice];
    }))));
    const writer = usable.find((x) => x.job === 'writer');
    if (writer) void rememberWriter(writer.suggestion.choice).catch(() => {});
  };

  return (
    <div className="models">
      <section className="make-all">
        <p>
          This cartoon has {list([
            `${plural(needs.lines, 'line')} for ${plural(needs.speakers, 'voice')} in ${list(needs.languages.map(languageName))}`,
            ...(needs.places ? [`${plural(needs.places, 'background')} to paint`] : []),
            ...(needs.drawn ? [`${plural(needs.drawn, 'thing')} to draw`] : []), ...(needs.painted ? [`${plural(needs.painted, 'thing')} or ${needs.painted === 1 ? 'picture' : 'pictures'} to paint`] : []),
          ])}.
        </p>
        {alone ? (
          <div className="make-row">
            <button className="primary" onClick={onServices}>Add an AI service</button>
            <p className="note">Until then, the free demo stands in for every job. It is not real AI.</p>
          </div>
        ) : (
          <>
            <fieldset className="aims">
              <legend>Suggest for</legend>
              {(Object.keys(AIMS) as Aim[]).map((key) => (
                <label key={key}><input type="radio" name="aim" checked={aim === key} onChange={() => setAim(key)} />{AIMS[key]}</label>
              ))}
            </fieldset>
            <div className="make-row">
              <button className="primary" disabled={offers.loading || usable.length === 0 || allUsed} onClick={useAll}>
                {offers.loading ? 'Looking at your models…' : allUsed ? 'All suggestions are used' : 'Use all suggestions'}
              </button>
              {!offers.loading && counted.length > 0 && (
                <p className="note">
                  Making the whole cartoon once: {inDollars(total)}{unpriced.length > 0 && `, not counting the ${unpriced.join(' and ')}, whose price is not known`}. A rough guess. Choosing costs nothing.
                </p>
              )}
            </div>
          </>
        )}
        {offers.errors.map((e) => <p key={e} className="bad" role="alert">{e}</p>)}
      </section>
      <ul className="job-cards">{found.filter((x) => x.needed).map(card)}</ul>
      {later.length > 0 && (
        <details className="later-jobs">
          <summary>Not needed yet: {list(later.map((x) => JOBS[x.job].title.toLowerCase()))}</summary>
          <ul className="job-cards">{later.map(card)}</ul>
        </details>
      )}
      {picking && <ChooseModel open={open} project={project} ai={ai} job={picking} onClose={() => setPicking(null)} onServices={onServices} />}
      <Things open={open} project={project} />
      <div className="buttons"><button onClick={onServices}>AI services and keys</button></div>
    </div>
  );
}

function JobCard({ job, project, ai, offers, needs, needed, suggestion, onChoose, onPick }: {
  job: AiJob; project: Project; ai: AiState; offers: Offers; needs: Needs; needed: boolean; suggestion: Suggestion | string | null; onChoose: (choice: AiChoice) => void; onPick: () => void;
}) {
  const { title, about, later } = JOBS[job];
  const voices = job === 'voice' ? offers.offers.speech : [];
  const chosen = project.ai?.[job];
  const proposal = suggestion && typeof suggestion !== 'string' ? suggestion : null;
  const agreed = !!proposal && same(chosen, proposal.choice);
  const price = proposal && needed && proposal.usd !== null && (proposal.usd > 0 || proposal.free) ? inDollars(proposal.usd) : '';
  const info = chosen && offers.offers[JOB_KINDS[job]].find((o) => same(chosen, { connection: o.connection.id, model: o.model.id }))?.model;
  const fit = info && fitOf(job, needs, info);
  const gone = !!chosen && !info && offers.offers[JOB_KINDS[job]].some((o) => o.connection.id === chosen.connection);
  const known = !chosen || ai.connections.some((c) => c.id === chosen.connection);
  const alone = ai.connections.every((c) => c.builtIn);
  /** While a suggestion waits for an answer, it is the one worth trying. */
  const tried = alone ? demoChoice(job) : agreed || !proposal ? known ? chosen : undefined : proposal.choice;
  const own = job === 'voice' ? speakersOf(project).filter((s) => s.voice) : [];
  const [thing] = thingsToMake(project).filter((t) => artOf(t) === (job === 'drawer' ? 'drawn' : 'painted'));
  const sample = (job === 'drawer' || job === 'illustrator') && thing
    ? `${[thing.name, thing.about].filter((x) => x?.trim()).join(': ')}.${job === 'drawer' ? '' : ` Style: ${project.style}. Only this, with nothing around it and no text.`}` : undefined;
  return (
    <li>
      <header>
        <span className="about"><b>{title}</b><small>{about}</small></span>
        {!needed && later && <small className="tag">{later}</small>}
      </header>
      {alone && known && <p className="note">The demo stands in for this.</p>}
      {chosen && !(alone && known) && (
        <p className="uses">
          <Icon name={known ? 'check' : 'close'} />
          <span>Uses <b>{describeChoice(ai, offers, job, chosen)}</b>{agreed && ', as suggested'}</span>
        </p>
      )}
      {gone && <p className="note">The service does not list this model, so nothing is known about it. Try it before relying on it.</p>}
      {fit?.cannot.map((x) => <p key={x} className="bad">{x}</p>)}
      {!agreed && fit?.beware.map((x) => <p key={x} className="note">{x}</p>)}
      {own.length > 0 && <p className="note">{own.map((s) => s.name || 'No name').join(' and ')} {own.length === 1 ? 'has a voice of its own' : 'have voices of their own'}, which {own.length === 1 ? 'does' : 'do'} not change with this.</p>}
      {suggestion === null && !chosen && !alone && <p className="note">Looking at your models…</p>}
      {typeof suggestion === 'string' && <p className="note">{suggestion}</p>}
      {proposal && (
        <div className={agreed ? '' : 'proposal'}>
          {!agreed && <p>{chosen ? 'Suggested instead' : 'Suggested'}: <b>{describeChoice(ai, offers, job, proposal.choice)}</b>{price && `, ${price}`}</p>}
          <ul className="reasons">
            {proposal.why.map((x) => <li key={x}>{x}</li>)}
            {agreed && price && <li>For this cartoon: {price}</li>}
            {proposal.beware.map((x) => <li key={x} className="beware">{x}</li>)}
          </ul>
        </div>
      )}
      {chosen && job === 'voice' && !alone && known && (
        <VoiceBox choice={chosen} offers={voices} onChange={onChoose} />
      )}
      <div className="card-actions">
        {proposal && !agreed && <button className={chosen ? '' : 'chosen'} onClick={() => onChoose(proposal.choice)}>Use it</button>}
        {!alone && <button onClick={onPick}>{chosen || proposal ? 'Choose another' : 'Choose a model'}</button>}
        {tried && <TryIt ai={ai} job={job} choice={tried} input={sample} />}
      </div>
    </li>
  );
}

/** Which voice of the chosen model is the cartoon's usual one. */
function VoiceBox({ choice, offers, onChange }: { choice: AiChoice; offers: Offers['offers']['speech']; onChange: (choice: AiChoice) => void }) {
  const voices = offers.find((o) => same(choice, { connection: o.connection.id, model: o.model.id }))?.model.voices;
  return (
    <div className="voice-box">
      <span>Voice</span>
      <Combobox
        key={choice.model} label="Voice" value={choice.voice ?? ''} placeholder={voices ? 'Choose a voice' : 'Voice name'}
        options={(voices ?? []).map((v) => ({ id: v.id, label: v.name ?? v.id, note: v.note }))} onPick={(voice) => onChange({ ...choice, voice })}
      />
    </div>
  );
}

const ARTS: Record<Art, string> = { drawn: 'Draw', painted: 'Paint' };

/** For each thing without a picture, whether AI should draw it with shapes or paint it. */
function Things({ open, project }: { open: OpenProject; project: Project }) {
  const things = thingsToMake(project);
  const set = (thing: ElementOf<'thing'>, art: Art) => open.update((p) => updateElement(keepScripted(p, thing.id), thing.id, 'thing', (e) => {
    const { art: _, ...rest } = e;
    // Agreeing with the suggestion is not a choice, so it can still follow a new description.
    return suggestedArt(e).art === art ? rest : { ...rest, art };
  }));
  return (
    <section className="things">
      <h2>How things are made</h2>
      {things.length === 0
        ? <p className="note">No things waiting for a picture. When you add a car, an animal or a throne, you choose here whether it is drawn with simple shapes or painted.</p>
        : (
          <ul>
            {things.map((thing) => {
              const { art: usual, why } = suggestedArt(thing);
              return (
                <li key={thing.id}>
                  <span className="about"><b>{thing.name || 'No name'}</b><small>Suggested: {ARTS[usual].toLowerCase()}, because {why}.</small></span>
                  <span className="buttons" role="group" aria-label={`How ${thing.name || 'this'} is made`}>
                    {(Object.keys(ARTS) as Art[]).map((art) => (
                      <button key={art} className={artOf(thing) === art ? 'chosen' : ''} aria-pressed={artOf(thing) === art} onClick={() => set(thing, art)}>{ARTS[art]}</button>
                    ))}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      <p className="note">They are made with the voices and backgrounds, after the storyboard. Shapes can be changed later in words; a painting shows more detail but has to be painted again to change it.</p>
    </section>
  );
}

/** The cartoon's models in a window, or just those for one job, with the AI services one step further in. */
export function ModelsDialog({ open, project, job, onClose }: { open: OpenProject; project: Project; job?: AiJob; onClose: () => void }) {
  const { value: ai, error } = useAi();
  const [services, setServices] = useState(false);
  const [all, setAll] = useState(!job);
  const frame = (content: ReactNode) => <Dialog title="Models for this cartoon" onClose={onClose} wide>{content}</Dialog>;
  if (services) return <AiSettings onClose={() => setServices(false)} />;
  if (error || !ai) return frame(error ? <p className="bad" role="alert">{error}</p> : <p className="note">Loading…</p>);
  if (job && !all) return <ChooseModel open={open} project={project} ai={ai} job={job} onClose={onClose} onAll={() => setAll(true)} onServices={() => setServices(true)} />;
  return frame(<Models open={open} project={project} ai={ai} onServices={() => setServices(true)} />);
}

/** Who writes: this cartoon's own choice, or else the writer used last, or else the best value. */
export function useWriter(project: Project, ai: AiState): { choice: AiChoice; offers: Offers; settled: boolean } {
  const offers = useOffers(ai.connections);
  if (project.ai?.writer) return { choice: project.ai.writer, offers, settled: true };
  const last = ai.lastWriter ?? ai.jobs.writer;
  if (last && ai.connections.some((c) => c.id === last.connection && !c.builtIn)) return { choice: last, offers, settled: true };
  const best = suggest('writer', needsOf(project), offers.offers.text, 'value');
  return { choice: typeof best === 'string' ? choiceFor(project, 'writer') : best.choice, offers, settled: !offers.loading };
}

/** One line under the idea. All other models are chosen after the script, when it is clear what is needed. */
export function WriterChoice({ project, ai, onServices }: { project: Project; ai: AiState; onServices: () => void }) {
  const openModels = useContext(OpenModels);
  const { choice, offers, settled } = useWriter(project, ai);
  const alone = ai.connections.every((c) => c.builtIn);
  return (
    <div className="written-by">
      <p>
        {settled ? <span>Written by <b>{describeChoice(ai, offers, 'writer', choice)}</b>.</span> : <span className="note">Looking for a good writer among your models…</span>}
        {alone
          ? <button type="button" className="link" onClick={onServices}>Add an AI service</button>
          : <button type="button" className="link" onClick={() => openModels?.('writer')}>Change</button>}
      </p>
      {alone && <p className="note">The demo is free, but it always writes the same sample, whatever the idea.</p>}
      <p className="note">Models for everything else are suggested once the script is ready.</p>
    </div>
  );
}
