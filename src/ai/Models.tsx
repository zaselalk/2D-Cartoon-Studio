/** Which model does which job in this cartoon, with suggestions worked out from what the cartoon needs. */
import { createContext, useState } from 'react';
import { rememberWriter } from '../api';
import { Dialog } from '../Dialog';
import { updateElement } from '../document/edit';
import { AI_JOBS, type AiChoice, type AiJob, type Art, type ElementOf, JOB_KINDS, type Project } from '../document/schema';
import { speakersOf } from '../elements';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { AiSettings } from './AiSettings';
import { chooseModels, choiceFor, demoChoice } from './choices';
import { languageName } from './languages';
import { ModelPicker, TryIt } from './ModelPicker';
import { artOf, type Needs, needsOf, suggestedArt, thingsToMake } from './needs';
import { type Offers, useAi, useOffers } from './store';
import { type Aim, AIMS, fitOf, inDollars, isNeeded, list, plural, suggest, type Suggestion } from './suggest';
import type { AiState } from './types';

const JOBS: Record<AiJob, { title: string; about: string; later?: string }> = {
  writer: { title: 'Writer', about: 'Writes the script' },
  director: { title: 'Director', about: 'Turns it into scenes, moves and shots' },
  translator: { title: 'Translator', about: 'Puts the lines into other languages', later: 'Needed once you add a language' },
  voice: { title: 'Voice', about: 'Speaks the lines' },
  background: { title: 'Background artist', about: 'Paints the places' },
  drawer: { title: 'Shape artist', about: 'Draws things with simple shapes: sharp at any size, easy to change', later: 'Needed once a thing is to be drawn' },
  illustrator: { title: 'Illustrator', about: 'Paints detailed things and full-screen pictures', later: 'Needed once a thing or picture is to be painted' },
};

/** Opens the models of the current cartoon from wherever a job is mentioned. */
export const OpenModels = createContext<(() => void) | null>(null);

const same = (a: AiChoice | undefined, b: AiChoice) => a?.connection === b.connection && a.model === b.model;

/** The name and service of a choice, as people know them. */
export function describeChoice(ai: AiState, offers: Offers, job: AiJob, choice: AiChoice): string {
  const connection = ai.connections.find((c) => c.id === choice.connection);
  if (!connection) return `${choice.model}, from a service that is not set up on this computer`;
  if (connection.builtIn) return 'the demo, which is not real AI';
  const model = offers.offers[JOB_KINDS[job]].find((o) => o.connection.id === choice.connection && o.model.id === choice.model)?.model;
  return `${model?.name ?? choice.model}, through ${connection.label}`;
}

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

  const choose = (job: AiJob, choice: AiChoice) => {
    open.update((p) => chooseModels(p, { [job]: choice }));
    if (job === 'writer') void rememberWriter(choice).catch(() => {});
  };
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
            ...(needs.drawn ? [`${plural(needs.drawn, 'thing')} to draw`] : []), ...(needs.painted ? [`${plural(needs.painted, 'thing')} to paint`] : []),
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
      <ul className="job-cards">
        {found.map(({ job, needed, suggestion }) => (
          <JobCard
            key={job} job={job} project={project} ai={ai} offers={offers} needs={needs} needed={needed}
            suggestion={alone || offers.loading ? null : suggestion} onChoose={(choice) => choose(job, choice)}
          />
        ))}
      </ul>
      <Things open={open} project={project} />
      <div className="buttons"><button onClick={onServices}>AI services and keys</button></div>
    </div>
  );
}

function JobCard({ job, project, ai, offers, needs, needed, suggestion, onChoose }: {
  job: AiJob; project: Project; ai: AiState; offers: Offers; needs: Needs; needed: boolean; suggestion: Suggestion | string | null; onChoose: (choice: AiChoice) => void;
}) {
  const [picking, setPicking] = useState(false);
  const { title, about, later } = JOBS[job];
  const chosen = project.ai?.[job];
  const proposal = suggestion && typeof suggestion !== 'string' ? suggestion : null;
  const agreed = !!proposal && same(chosen, proposal.choice);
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
          {!agreed && <p>{chosen ? 'Suggested instead' : 'Suggested'}: <b>{describeChoice(ai, offers, job, proposal.choice)}</b>{needed && proposal.usd !== null && `, ${inDollars(proposal.usd)}`}</p>}
          <ul className="reasons">
            {proposal.why.map((x) => <li key={x}>{x}</li>)}
            {agreed && needed && proposal.usd !== null && <li>For this cartoon: {inDollars(proposal.usd)}</li>}
            {proposal.beware.map((x) => <li key={x} className="beware">{x}</li>)}
          </ul>
        </div>
      )}
      {picking && <div className="job"><ModelPicker ai={ai} job={job} value={chosen ?? proposal?.choice ?? demoChoice(job)} sample={sample} onChange={onChoose} /></div>}
      <div className="card-actions">
        {proposal && !agreed && !picking && <button className={chosen ? '' : 'chosen'} onClick={() => onChoose(proposal.choice)}>Use it</button>}
        {!alone && <button aria-expanded={picking} onClick={() => setPicking(!picking)}>{picking ? 'Done' : 'Choose another'}</button>}
        {tried && !picking && <TryIt ai={ai} job={job} choice={tried} input={sample} />}
      </div>
    </li>
  );
}

const ARTS: Record<Art, string> = { drawn: 'Draw', painted: 'Paint' };

/** For each thing without a picture, whether AI should draw it with shapes or paint it. */
function Things({ open, project }: { open: OpenProject; project: Project }) {
  const things = thingsToMake(project);
  const set = (thing: ElementOf<'thing'>, art: Art) => open.update((p) => updateElement(p, thing.id, 'thing', (e) => {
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
      <p className="note">To draw a thing, select it in the timeline and choose Create with AI. Painting them is not possible yet; until then, use a drawing or your own picture.</p>
    </section>
  );
}

/** The same in a window, with the AI services one step further in. */
export function ModelsDialog({ open, project, onClose }: { open: OpenProject; project: Project; onClose: () => void }) {
  const { value: ai, error } = useAi();
  const [services, setServices] = useState(false);
  if (services) return <AiSettings onClose={() => setServices(false)} />;
  return (
    <Dialog title="Models for this cartoon" onClose={onClose} wide>
      {error && <p className="bad" role="alert">{error}</p>}
      {ai ? <Models open={open} project={project} ai={ai} onServices={() => setServices(true)} /> : !error && <p className="note">Loading…</p>}
    </Dialog>
  );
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
export function WriterChoice({ open, project, ai, onServices }: { open: OpenProject; project: Project; ai: AiState; onServices: () => void }) {
  const [picking, setPicking] = useState(false);
  const { choice, offers, settled } = useWriter(project, ai);
  const alone = ai.connections.every((c) => c.builtIn);
  return (
    <div className="written-by">
      <p>
        {settled ? <span>Written by <b>{describeChoice(ai, offers, 'writer', choice)}</b>.</span> : <span className="note">Looking for a good writer among your models…</span>}
        {alone
          ? <button type="button" className="link" onClick={onServices}>Add an AI service</button>
          : <button type="button" className="link" aria-expanded={picking} onClick={() => setPicking(!picking)}>{picking ? 'Done' : 'Change'}</button>}
      </p>
      {alone && <p className="note">The demo is free, but it always writes the same sample, whatever the idea.</p>}
      {picking && (
        <div className="job">
          <ModelPicker
            ai={ai} job="writer" value={choice}
            onChange={(next) => { open.update((p) => chooseModels(p, { writer: next })); void rememberWriter(next).catch(() => {}); }}
          />
        </div>
      )}
      <p className="note">Models for everything else are suggested once the script is ready.</p>
    </div>
  );
}
