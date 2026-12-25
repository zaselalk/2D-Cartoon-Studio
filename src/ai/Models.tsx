/** Which model does which job in this cartoon, with suggestions worked out from what the cartoon needs. */
import { type ReactNode, useContext, useState } from 'react';
import { rememberWriter } from '../api';
import { Dialog } from '../Dialog';
import { AI_JOBS, type AiChoice, type AiJob, JOB_KINDS, type Project } from '../document/schema';
import { speakersOf } from '../elements';
import type { OpenProject } from '../projectStore';
import { AiSettings } from './AiSettings';
import { chooseModels, choiceFor, demoChoice } from './choices';
import { ArtButtons, ARTS, useArtPrices } from './ArtButtons';
import { FreeLeft } from './FreeLeft';
import { ChooseModel, describeChoice, hasOnlyDemo, JOBS, OpenModels, sameModel as same, setModel } from './ChooseModel';
import { languageName } from './languages';
import { TryIt } from './ModelPicker';
import { artOf, type JobState, type Needs, needsLeft, needsOf, stateOf, suggestionFor, thingsToMake } from './needs';
import { isLimited, slowBefore } from './progress';
import { type Offers, useAi, useFreeLeft, useOffers } from './store';
import { ThinkLess } from './ThinkLess';
import { type Aim, AIMS, costOf, fitOf, inDollars, inShort, list, type Offer, plural, type Stars, starsOf, suggest, type Suggestion } from './suggest';
import type { AiState } from './types';
import { VoicePicker } from './VoicePicker';

export function Models({ open, project, ai, onServices }: { open: OpenProject; project: Project; ai: AiState; onServices: () => void }) {
  const [aim, setAim] = useState<Aim>('value');
  const offers = useOffers(ai.connections);
  const needs = needsOf(project);
  const alone = hasOnlyDemo(ai);
  const found = AI_JOBS.map((job): Found => {
    const listed = offers.offers[JOB_KINDS[job]];
    const state = stateOf(project, job, needs);
    const chosen = project.ai?.[job];
    const suggestion = suggest(job, needs, listed, aim);
    const inUse = chosen ?? (typeof suggestion === 'string' ? undefined : suggestion.choice);
    const offer = inUse && listed.find((o) => same(inUse, { connection: o.connection.id, model: o.model.id }));
    const demo = chosen?.connection === 'demo';
    const usd = demo ? 0 : offer ? costOf(job, needsLeft(project, job, needs), offer.model, offer.usual?.[job]) : null;
    return { job, state, suggestion, chosen, offer, usd };
  });
  const usable = found.flatMap(({ job, suggestion }) => (typeof suggestion === 'string' ? [] : [{ job, suggestion }]));
  const allUsed = usable.length > 0 && usable.every(({ job, suggestion }) => same(project.ai?.[job], suggestion.choice));
  const ahead = found.filter((x) => x.state === 'now');
  const total = ahead.reduce((sum, x) => sum + (x.usd ?? 0), 0);
  const unpriced = ahead.filter((x) => x.usd === null).map((x) => JOBS[x.job].title.toLowerCase());

  const [picking, setPicking] = useState<AiJob | null>(null);
  const row = (x: Found) => (
    <JobRow key={x.job} {...x} project={project} ai={ai} offers={offers} needs={needs} onChoose={(choice) => setModel(open, x.job, choice)} onPick={() => setPicking(x.job)} />
  );
  const [done, later] = [found.filter((x) => x.state === 'done'), found.filter((x) => x.state === 'later')];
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
        {alone ? (
          <div className="make-row">
            <button className="primary" onClick={onServices}>Add an AI service</button>
            <p className="note">Until then, the free demo stands in for every job. It is not real AI.</p>
          </div>
        ) : (
          <>
            {ahead.length > 0 && (
              <p className="total" role="status">
                <span>{offers.loading ? 'Looking at your models…' : <><b>{total === 0 && unpriced.length ? 'Price not known' : sentence(inDollars(total))}</b> for what is still to come{unpriced.length > 0 && total > 0 && `, not counting the ${list(unpriced)}`}.</>}</span>
                <small>{list([
                  `${plural(needs.lines, 'line')} in ${list(needs.languages.map(languageName))}`,
                  ...(needs.places ? [plural(needs.places, 'background')] : []),
                  ...(needs.drawn ? [plural(needs.drawn, 'drawing')] : []), ...(needs.painted ? [plural(needs.painted, 'painting')] : []),
                ])} in this cartoon. A rough guess.</small>
              </p>
            )}
            <div className="make-row">
              <button className={allUsed ? '' : 'primary'} disabled={offers.loading || usable.length === 0 || allUsed} onClick={useAll}>
                {allUsed ? 'All suggestions are used' : 'Use all suggestions'}
              </button>
              <fieldset className="aims">
                <legend>Suggest for</legend>
                {(Object.keys(AIMS) as Aim[]).map((key) => (
                  <label key={key}><input type="radio" name="aim" checked={aim === key} onChange={() => setAim(key)} />{AIMS[key]}</label>
                ))}
              </fieldset>
            </div>
          </>
        )}
        {offers.errors.map((e) => <p key={e} className="bad" role="alert">{e}</p>)}
      </section>
      {ahead.length > 0 && <ul className="job-rows">{ahead.map(row)}</ul>}
      {done.length > 0 && (
        <details className="later-jobs" open={ahead.length === 0}>
          <summary>Already done: {list(done.map((x) => JOBS[x.job].title.toLowerCase()))}</summary>
          <ul className="job-rows">{done.map(row)}</ul>
        </details>
      )}
      {later.length > 0 && (
        <details className="later-jobs">
          <summary>Not needed yet: {list(later.map((x) => JOBS[x.job].title.toLowerCase()))}</summary>
          <ul className="job-rows">{later.map(row)}</ul>
        </details>
      )}
      {picking && <ChooseModel open={open} project={project} ai={ai} job={picking} onClose={() => setPicking(null)} onServices={onServices} />}
      <Things open={open} project={project} ai={ai} />
      <div className="buttons"><button onClick={onServices}>AI services and keys</button></div>
    </div>
  );
}

const sentence = (text: string) => `${text[0].toUpperCase()}${text.slice(1)}`;
interface Found {
  job: AiJob; state: JobState; suggestion: Suggestion | string; chosen: AiChoice | undefined;
  /** What does the job: the chosen model, or the suggested one until something is chosen. */
  offer: Offer | undefined;
  usd: number | null;
}

/** One job on one line. The number with the star stands for the tests; pressing it says the rest in words. */
function JobRow({ job, state, suggestion, chosen, offer, usd, project, ai, offers, needs, onChoose, onPick }: Found & {
  project: Project; ai: AiState; offers: Offers; needs: Needs; onChoose: (choice: AiChoice) => void; onPick: () => void;
}) {
  const [telling, setTelling] = useState(false);
  const { title, about, later } = JOBS[job];
  const listed = offers.offers[JOB_KINDS[job]];
  const alone = hasOnlyDemo(ai);
  const known = !chosen || ai.connections.some((c) => c.id === chosen.connection);
  const demo = known && (chosen?.connection === 'demo' || alone);
  const proposal = !alone && !offers.loading && typeof suggestion !== 'string' ? suggestion : null;
  const agreed = !!proposal && same(chosen, proposal.choice);
  const other = chosen && proposal && !agreed ? listed.find((o) => same(proposal.choice, { connection: o.connection.id, model: o.model.id })) : undefined;
  const gone = !!chosen && known && !demo && !offer && listed.some((o) => o.connection.id === chosen.connection);
  const fit = offer && fitOf(job, needs, offer.model);
  const left = useFreeLeft(offer && isLimited(offer.model.id) ? offer.connection.id : undefined);
  // The number itself says more than that there is a limit. Once it has made something, there is no need to warn about the account.
  const beware = (fit?.beware ?? []).filter((x) => !(offer?.model.paidOnly && offer.usual && Object.keys(offer.usual).length && /free Google account/.test(x)) && !(left && /daily limits/.test(x)));
  const rating = offer && starsOf(job, needs, listed, offer.model);
  const choice = alone ? demoChoice(job) : known ? chosen ?? proposal?.choice : undefined;
  const cost = usd === null ? 'price not known' : usd === 0 && !demo && !offer?.model.free ? '' : inDollars(usd);
  const own = job === 'voice' ? speakersOf(project).filter((s) => s.voice) : [];
  const [thing] = thingsToMake(project).filter((t) => artOf(project, t) === (job === 'drawer' ? 'drawn' : 'painted'));
  const sample = (job === 'drawer' || job === 'illustrator') && thing
    ? `${[thing.name, thing.about].filter((x) => x?.trim()).join(': ')}.${job === 'drawer' ? '' : ` Style: ${project.style}. Only this, with nothing around it and no text.`}` : undefined;
  const slow = !demo && slowBefore(offer?.took?.[job]);
  const id = `about-${job}`;
  return (
    <li>
      <span className="job" title={about}><b>{title}</b></span>
      <span className="model">
        {!known ? <span className="bad">{chosen!.model}: its service is not set up here</span>
          : demo ? 'Demo, not real AI'
            : offer ? <>{offer.model.name}{!chosen && <em>Suggested {proposal && <button type="button" className="link" onClick={() => onChoose(proposal.choice)}>Use it</button>}</em>}</>
              : chosen ? chosen.model : offers.loading ? 'Looking at your models…' : 'Not chosen'}
      </span>
      <button type="button" className="stars" aria-expanded={telling} aria-controls={id} title={rating?.why ?? about} onClick={() => setTelling(!telling)}>
        {!demo && offer && (rating!.stars === null ? <span className="untested">not tested</span> : <><i aria-hidden="true">★</i>{rating!.stars.toFixed(1)}</>)}
        <span className="info" aria-hidden="true">i</span><span className="sr">About this choice</span>
      </button>
      <span className="cost">{!offers.loading && (demo || offer) && cost}{state === 'done' && !demo && !!usd && ' again'}</span>
      <span className="card-actions">
        {!alone && <button onClick={onPick}>{chosen || proposal ? 'Change' : 'Choose'}</button>}
        {choice && job !== 'voice' && <TryIt ai={ai} job={job} choice={choice} input={sample} />}
      </span>
      {gone && <p className="warn">Not on its service's list, so nothing is known about it</p>}
      {fit?.cannot.map((x) => <p key={x} className="bad" title={x}>{inShort(x)}</p>)}
      {beware.map((x) => <p key={x} className="warn" title={x}>{inShort(x)}</p>)}
      {left && offer && <FreeLeft connection={offer.connection.id} model={offer.model.id} />}
      {slow && <p className="warn">{slow}</p>}
      {chosen && known && !demo && <ThinkLess choice={chosen} model={offer?.model} onChange={onChoose} />}
      {!alone && !offers.loading && typeof suggestion === 'string' && !chosen && <p className="warn">{suggestion}</p>}
      {other && proposal && (
        <p className="instead">
          Suggested: {other.model.name}<Short {...starsOf(job, needs, listed, other.model)} />{proposal.usd !== null && state === 'now' && `, ${inDollars(costOf(job, needsLeft(project, job, needs), other.model, other.usual?.[job]) ?? 0)}`}
          <button type="button" className="link" title={proposal.why.join('. ')} onClick={() => onChoose(proposal.choice)}>Use it</button>
        </p>
      )}
      {choice && job === 'voice' && (chosen || alone) && (
        <VoicePicker key={`${choice.connection}/${choice.model}`} ai={ai} choice={choice} language={project.activeLanguage} onPick={(voice) => onChoose({ ...choice, voice })} />
      )}
      {telling && (
        <ul className="reasons" id={id}>
          <li>{about}.{state === 'later' && later && ` ${later}.`}</li>
          {offer && !demo && ai.connections.length > 2 && <li>Through {offer.connection.label}.</li>}
          {rating && !demo && <li>{rating.why}</li>}
          {(agreed || !chosen) && proposal?.why.slice(1).map((x) => <li key={x}>{x}.</li>)}
          {!(agreed || !chosen) && fit?.good.map((x) => <li key={x}>{x}.</li>)}
          {[...fit?.cannot ?? [], ...fit?.beware ?? []].map((x) => <li key={x} className="beware">{x}</li>)}
          {own.length > 0 && <li>{list(own.map((s) => s.name || 'No name'))} {own.length === 1 ? 'has a voice of its own' : 'have voices of their own'}, which {own.length === 1 ? 'does' : 'do'} not change with this.</li>}
        </ul>
      )}
    </li>
  );
}

const Short = ({ stars }: Stars) => (stars === null ? null : <> <i className="star" aria-hidden="true">★</i> {stars.toFixed(1)}</>);

/** For each thing without a picture, whether AI should draw it with shapes or paint it. */
function Things({ open, project, ai }: { open: OpenProject; project: Project; ai: AiState }) {
  const things = thingsToMake(project);
  const prices = useArtPrices(project, ai);
  if (things.length === 0) return null;
  return (
    <section className="things">
      <h2>How things are made</h2>
      <ul>
        {things.map((thing) => {
          const { art: usual, why } = suggestionFor(project, thing);
          return (
            <li key={thing.id}>
              <span className="about"><b>{thing.name || 'No name'}</b><small>Suggested: {ARTS[usual].toLowerCase()}, because {why}.</small></span>
              <ArtButtons open={open} project={project} thing={thing} prices={prices} />
            </li>
          );
        })}
      </ul>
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
export function WriterChoice({ open, project, ai, onServices }: { open: OpenProject; project: Project; ai: AiState; onServices: () => void }) {
  const openModels = useContext(OpenModels);
  const { choice, offers, settled } = useWriter(project, ai);
  const alone = ai.connections.every((c) => c.builtIn);
  const offer = offers.offers.text.find((o) => same(choice, { connection: o.connection.id, model: o.model.id }));
  const slow = settled && slowBefore(offer?.took?.writer);
  return (
    <div className="written-by">
      <p>
        {settled ? <span>Written by <b>{describeChoice(ai, offers, 'writer', choice)}</b>.</span> : <span className="note">Looking for a good writer among your models…</span>}
        {alone
          ? <button type="button" className="link" onClick={onServices}>Add an AI service</button>
          : <button type="button" className="link" onClick={() => openModels?.('writer')}>Change</button>}
      </p>
      {settled && <FreeLeft connection={choice.connection} model={choice.model} />}
      {slow && <p className="warn">{slow}.</p>}
      {settled && !alone && <ThinkLess choice={choice} model={offer?.model} onChange={(to) => setModel(open, 'writer', to)} />}
      {alone && <p className="note">The demo is free, but it always writes the same sample, whatever the idea.</p>}
      <p className="note">Models for everything else are suggested once the script is ready.</p>
    </div>
  );
}
