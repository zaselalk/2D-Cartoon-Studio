/** Buttons that ask for voices and art, and what became of each request. */
import { type ReactNode, useContext, useEffect, useState } from 'react';
import { WaitButton } from '../Busy';
import type { AiJob, Project } from '../document/schema';
import { nameOf } from '../elements';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { needsModel, OpenModels } from './ChooseModel';
import { usePriceOf } from './prices';
import { jobFor, make, notAskedFor, queueOf, useQueue } from './queue';
import { AskToWait, FreeLeft, sayWhen, useCountdown } from './FreeLeft';
import { LiveLine } from './LiveLine';
import { isLimited } from './progress';
import { useAi } from './store';
import { inDollars, list } from './suggest';
import { choiceFor } from './choices';
import type { AiState } from './types';
import { MOST_AT_ONCE } from './replies';
import { canShare, choiceForItem, type Item, itemKey, jobOfItem, missingItems } from './work';

const many = (one: string) => `${one.replace(' or ', 's or ')}s`;
const plural = (n: number, one: string) => `${n} ${n === 1 ? one : many(one)}`;
const UNITS: Partial<Record<AiJob, string>> = { voice: 'voice', background: 'background', drawer: 'drawing', illustrator: 'painting' };

/** Things to be drawn share requests. */
const requestsFor = (p: Project, items: Item[]) => { const shared = items.filter((x) => canShare(p, x)).length; return Math.ceil(shared / MOST_AT_ONCE) + items.length - shared; };

/** How many requests go where, so that nobody is surprised by the bill. */
export function requestSummary(project: Project, ai: AiState, items: Item[]): { free: boolean; missing: boolean; undecided?: AiJob; requests: number; parts: string[] } {
  const groups = new Map<string, Item[]>();
  for (const item of items) {
    const { connection, model } = choiceForItem(project, item);
    const key = `${jobOfItem(project, item)}/${connection}/${model}`;
    groups.set(key, [...groups.get(key) ?? [], item]);
  }
  let free = true;
  let missing = false;
  let requests = 0;
  const parts = [...groups.values()].map((of) => {
    const [item] = of;
    const sent = requestsFor(project, of);
    requests += sent;
    const { connection, model } = choiceForItem(project, item);
    const service = ai.connections.find((c) => c.id === connection);
    free &&= !!service?.builtIn;
    missing ||= !service;
    return `${plural(of.length, UNITS[jobOfItem(project, item)]!)}${sent < of.length ? ` in ${plural(sent, 'request')}` : ''} from ${!service ? 'a service that is not set up here' : service.builtIn ? 'the demo' : `${model} (${service.label})`}`;
  });
  return { free, missing, requests, undecided: [...new Set(items.map((item) => jobOfItem(project, item)))].find((job) => needsModel(ai, project, job)), parts };
}

/** What is missing and has not been asked for yet. */
export function useMissing(open: OpenProject, project: Project): Item[] {
  return notAskedFor(useQueue(open), missingItems(project), project.activeLanguage);
}

/** Asks for one thing. While it waits or is being made, it says so and can be taken back. */
export function MakeButton({ open, project, item, children, before, disabled, title = 'One request' }: {
  open: OpenProject; project: Project; item: Item; children: ReactNode; /** Done just before asking. */ before?: () => void; disabled?: boolean; title?: string;
}) {
  const state = useQueue(open);
  const job = jobFor(state, item, project.activeLanguage);
  if (job?.state === 'waiting') {
    return <button className="queued" onClick={() => queueOf(open).cancel(job.key)} title="Waiting. Press to take it out of the queue" aria-label="Waiting. Take it out of the queue"><span>Waiting</span><Icon name="close" /></button>;
  }
  return (
    <span className="maker">
      <WaitButton waiting={job?.state === 'making'} disabled={disabled} title={title} onClick={() => { before?.(); make(open, [job?.state === 'failed' ? job.item : item]); }}>
        {job?.state === 'failed' ? 'Try again' : children}
      </WaitButton>
      {job?.state === 'making' && (
        <button className="quiet" onClick={() => queueOf(open).cancel(job.key)} aria-label="Stop making it" title="Stop. The service may still charge for it."><Icon name="close" /></button>
      )}
    </span>
  );
}

/** Makes something that is there already once more, with room to say what should be different. */
export function MakeAgain({ open, project, item, children, what, before, disabled, title }: {
  open: OpenProject; project: Project; item: Extract<Item, { kind: 'picture' | 'element' }>; children: string; /** Such as "painting". */ what: string; before?: () => void; disabled?: boolean; title?: string;
}) {
  const [asking, setAsking] = useState(false);
  const [wish, setWish] = useState('');
  const job = jobFor(useQueue(open), item, project.activeLanguage);
  if (job) return <MakeButton open={open} project={project} item={item} before={before} disabled={disabled} title={title}>{children}</MakeButton>;
  if (!asking) return <button disabled={disabled} title={title} onClick={() => setAsking(true)}>{children}…</button>;
  const words = wish.trim();
  return (
    <form className="again-form" onSubmit={(e) => { e.preventDefault(); before?.(); make(open, [words ? { ...item, wish: words } : item]); setAsking(false); setWish(''); }}>
      <label className="f">
        <span>What should change?</span>
        <textarea
          rows={2} maxLength={1000} dir="auto" value={wish} autoFocus placeholder="Much larger, and in a darker red" onChange={(e) => setWish(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } else if (e.key === 'Escape') setAsking(false); }}
        />
      </label>
      <div className="buttons">
        <button className="chosen"><Icon name="ai" />{words ? 'Change it' : 'Make a new one'}</button>
        <button type="button" onClick={() => setAsking(false)}>Cancel</button>
      </div>
      <small className="note">One request. {words ? `The rest of the ${what} should stay as it is.` : 'Left empty, it starts from the description again.'} You can always go back to the {what} you have now.</small>
    </form>
  );
}

/** Why the last request for something failed. */
export function MakeProblem({ open, project, item }: { open: OpenProject; project: Project; item: Item }) {
  const job = jobFor(useQueue(open), item, project.activeLanguage);
  return job?.state === 'failed' ? <p className="bad" role="alert">{job.error}</p> : null;
}

/** Makes what a list still lacks, and offers to make the finished ones again, which costs as much as the first time. */
export function MakeList({ open, project, ai, items, what }: { open: OpenProject; project: Project; ai: AiState; items: Item[]; /** One of them, such as "voice". */ what: string }) {
  const [asking, setAsking] = useState(false);
  const state = useQueue(open);
  const priceOf = usePriceOf(project, ai);
  const openModels = useContext(OpenModels);
  useEffect(() => setAsking(false), [project.activeLanguage]);
  const lacking = new Set(missingItems(project).map(itemKey));
  const free = notAskedFor(state, items, project.activeLanguage);
  const missing = free.filter((item) => lacking.has(itemKey(item)));
  const finished = free.filter((item) => !lacking.has(itemKey(item)));
  const cost = (of: Item[]) => {
    const usd = priceOf(of);
    return `${plural(requestsFor(project, of), 'request')}${usd === null ? '' : `, ${inDollars(usd)}`}`;
  };
  const cannot = (of: Item[]) => { const { missing: unknown, undecided } = requestSummary(project, ai, of); return unknown || !!undecided; };
  if (asking && finished.length > 0) {
    return (
      <div className="make-list ask">
        <p>Make {finished.length === 1 ? `this ${what}` : `all ${finished.length} finished ${many(what)}`} again? This sends {cost(finished)}, and the new ones take the place of what you have.{what !== 'voice' && ' Earlier versions are kept.'}</p>
        <div className="buttons">
          <button onClick={() => { setAsking(false); make(open, finished); }}>Yes, make them again</button>
          <button onClick={() => setAsking(false)}>Keep what I have</button>
        </div>
      </div>
    );
  }
  if (missing.length === 0 && finished.length < 2) return null;
  const blocked = missing.length > 0 && cannot(missing);
  /** One for each service whose limit on free requests this counts towards. */
  const limited = [...new Map(missing.map((item) => choiceForItem(project, item)).filter((c) => isLimited(c.model)).map((c) => [c.connection, c])).values()];
  return (
    <div className="make-list">
      {missing.length > 0 && (
        <>
          <button disabled={blocked} onClick={() => make(open, missing)}><Icon name="ai" />Make {missing.length} missing {missing.length > 1 ? many(what) : what}</button>
          {blocked
            ? <small>Choose a model first. {openModels && <button type="button" className="link" onClick={() => openModels()}>Models</button>}</small>
            : <small>{cost(missing)}{limited.map(({ connection, model }) => <FreeLeft key={connection} connection={connection} model={model} inline />)}</small>}
        </>
      )}
      {finished.length > 1 && <button className="quiet again" disabled={cannot(finished)} onClick={() => setAsking(true)}>Make the finished ones again…</button>}
    </div>
  );
}

/** What is being made and what waits, for as long as there is anything. */
export function QueueBar({ open }: { open: OpenProject }) {
  const { value: ai } = useAi();
  const { jobs, done, paused, blocked, resting, left, live } = useQueue(open);
  const { project } = open.getState();
  const queue = queueOf(open);
  const count = (state: string) => jobs.filter((j) => j.state === state).length;
  const [making, waiting, failed] = [count('making'), count('waiting'), count('failed')];
  const seconds = useCountdown(resting);
  if (jobs.length === 0 && left.length === 0) return null;
  if (making + waiting + failed === 0) {
    return (
      <div className="queue-bar" role="status">
        <span>{left.length === 1 ? 'One request was' : `${left.length} requests were`} still waiting when you left.</span>
        <button onClick={() => queue.takeUp()}>Continue</button>
        <button className="quiet" onClick={() => queue.forgetLeft()}>Forget {left.length === 1 ? 'it' : 'them'}</button>
      </div>
    );
  }
  const parts = [making && `${making} being made`, waiting && `${waiting} waiting`, failed && `${failed} failed`, done && `${done} done`].filter(Boolean).join(', ');
  const stuck = waiting > 0 && blocked.length > 0;
  const later = blocked.flatMap((b) => b.until ?? []);
  return (
    <div className="queue-bar" role="status">
      {making > 0 && <span className="spinner" />}
      <b>{parts}</b>
      {waiting > 0 && (paused || stuck
        ? <button onClick={() => queue.goOn()}>Go on</button>
        : <button className="quiet" onClick={() => queue.pause()} title="Finishes what is being made, and starts nothing new">Pause</button>)}
      {waiting > 0 && <button className="quiet" onClick={() => queue.clearWaiting()}>Clear waiting</button>}
      {failed > 0 && <button onClick={() => queue.retryFailed()}>Try again</button>}
      {failed > 0 && <button className="quiet" onClick={() => queue.forgetFailed()}>Dismiss</button>}
      {paused && waiting > 0 && <small>Paused.</small>}
      {!paused && resting !== null && <small>The service has no room for more requests now. It is asked again {sayWhen(resting, seconds)}.</small>}
      {live.map(({ keys, live: one }) => {
        const names = jobs.flatMap(({ key, item }) => (keys.includes(key) && 'elementId' in item ? [nameOf(project, item.elementId)] : [])).filter(Boolean);
        return <LiveLine key={keys.join()} since={one.since} live={one} job={keys.length === 1 ? 'drawer' : undefined} less={choiceFor(project, 'drawer').think === 'less'} name={list(names)} />;
      })}
      {stuck && blocked.map(({ service, message }) => (
        <p key={service} className="bad" role="alert">{ai?.connections.find((c) => c.id === service)?.label ?? 'A service'} is stopped. {message}</p>
      ))}
      {stuck && later.length > 0 && <AskToWait until={Math.max(...later)} held={blocked.some((b) => b.held)} onWait={() => queue.waitForRoom()} onAnyway={() => void queue.sendAnyway()} />}
    </div>
  );
}
