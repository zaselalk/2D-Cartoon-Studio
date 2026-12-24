/** Shows what AI has been used for and what it cost. */
import { useEffect, useState } from 'react';
import { loadUsage, whenAiUsed } from '../api';
import type { AiJob } from '../document/schema';
import { Icon } from '../Icon';
import { JOBS } from './ChooseModel';
import { plural } from './suggest';
import type { UsageEntry } from './types';
import { exactDollars, type Group, groupUsage, type Period, PERIODS, type Sum, sumOf, within } from './usage';

/** Where the page is found. */
export const USAGE_ADDRESS = '#/usage';
const AT_ONCE = 20;

/** The record, for one cartoon or for everything, read again after each AI request. */
export function useUsage(projectId?: string): { value?: UsageEntry[]; error?: string } {
  const [state, setState] = useState<{ value?: UsageEntry[]; error?: string }>({});
  useEffect(() => {
    // Only the newest reading counts, in case an older one takes longer to arrive.
    let newest = 0;
    const read = () => {
      newest += 1;
      const mine = newest;
      loadUsage(projectId).then(
        (value) => { if (mine === newest) setState({ value }); },
        (error) => { if (mine === newest) setState((s) => ({ ...s, error: error instanceof Error ? error.message : String(error) })); },
      );
    };
    read();
    const stop = whenAiUsed(read);
    return () => { newest = -1; stop(); };
  }, [projectId]);
  return state;
}

const titleOf = (job: string) => (job === 'library' ? 'Library search' : JOBS[job as AiJob]?.title ?? job);
/** Says "about" when any of it is estimated. */
const dollars = ({ usd, estimated, requests, unknown }: Sum) =>
  (unknown === requests && requests > 0 ? 'not known' : `${estimated > 0 ? 'about ' : ''}${exactDollars(usd)}`);
const compact = new Intl.NumberFormat(undefined, { notation: 'compact', maximumFractionDigits: 1 });

function amounts({ input, output, pictures, seconds }: Sum): string {
  return [
    input + output > 0 && `${compact.format(input)} tokens read, ${compact.format(output)} written`,
    pictures > 0 && plural(pictures, 'picture'),
    seconds > 0 && `${plural(Math.max(1, Math.round(seconds)), 'second')} of speech`,
  ].filter(Boolean).join(' · ');
}

/** The running total of one cartoon. Shows nothing until it has used AI. */
export function CartoonCost({ projectId }: { projectId: string }) {
  const { value } = useUsage(projectId);
  if (!value?.length) return null;
  const sum = sumOf(value);
  return (
    <small>
      This cartoon so far: {plural(sum.requests, 'request')}, {sum.unknown === sum.requests ? 'price not known' : dollars(sum)}
      {sum.unknown > 0 && sum.unknown < sum.requests && `, not counting ${sum.unknown} whose price is not known`}.{' '}
      <a href={USAGE_ADDRESS}>See all AI usage</a>
    </small>
  );
}

/** `back` says where the button at the top leads. */
export function UsagePage({ back, onBack }: { back: string; onBack: () => void }) {
  const { value, error } = useUsage();
  const [period, setPeriod] = useState<Period>('month');
  useEffect(() => { scrollTo(0, 0); }, []);
  const entries = value && within(value, period);
  return (
    <main className="home usage">
      <header>
        <button className="quiet" onClick={onBack} title={back} aria-label={back}><Icon name="back" /></button>
        <h1>AI usage</h1>
        <fieldset className="aims">
          <legend className="unseen">Time</legend>
          {(Object.keys(PERIODS) as Period[]).map((key) => (
            <label key={key}><input type="radio" name="period" checked={period === key} onChange={() => setPeriod(key)} />{PERIODS[key]}</label>
          ))}
        </fieldset>
      </header>
      {error && <p className="bad" role="alert">{error}</p>}
      {!value && !error && <p className="note">Loading…</p>}
      {entries && (entries.length === 0
        ? <div className="empty"><p className="note">No AI requests {value.length ? 'in this time' : 'yet'}. The demo is not counted.</p></div>
        : <Report key={period} entries={entries} />)}
    </main>
  );
}

function Report({ entries }: { entries: UsageEntry[] }) {
  const sum = sumOf(entries);
  return (
    <>
      <section className="usage-total">
        <b>{dollars(sum)}</b>
        <span>{plural(sum.requests, 'request')}</span>
        <small>{amounts(sum)}</small>
        {sum.estimated > 0 && (
          <p className="note">
            {sum.estimated === sum.usd ? 'This is' : `${exactDollars(sum.estimated)} of this is`} worked out from list prices, because the service does not say what it charged.
            What a free plan covers costs you nothing, so your bill may be lower.
          </p>
        )}
        {sum.unknown > 0 && <p className="note">The price of {plural(sum.unknown, 'request')} is not known, so {sum.unknown === 1 ? 'it is' : 'they are'} not in the total.</p>}
      </section>
      <div className="usage-groups">
        <div>
          <Groups title="Cartoon" groups={groupUsage(entries, (e) => (e.project ? { key: e.project.id, label: e.project.name } : { key: '', label: 'Trying out models' }))} />
          <Groups title="Model" groups={groupUsage(entries, (e) => ({ key: `${e.service ?? ''}/${e.model}`, label: e.service ? `${e.model} (${e.service})` : e.model }))} />
        </div>
        <Groups title="Job" groups={groupUsage(entries, (e) => ({ key: e.job, label: titleOf(e.job) }))} />
      </div>
      <Requests entries={entries} />
    </>
  );
}

/** Every request, the latest first, some at a time. */
function Requests({ entries }: { entries: UsageEntry[] }) {
  const [shown, setShown] = useState(AT_ONCE);
  const latest = entries.toSorted((a, b) => b.at.localeCompare(a.at));
  return (
    <section className="usage-latest">
      <h2>Requests</h2>
      <ul>
        {latest.slice(0, shown).map((e, i) => (
          <li key={`${e.at}/${i}`}>
            <span>
              {titleOf(e.job)}{e.project ? ` for ${e.project.name}` : e.job === 'library' ? '' : ', trying it out'}
              {e.ended && <em> {e.ended === 'cancelled' ? 'Cancelled' : 'No usable answer'}</em>}
              <small>{new Date(e.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {[e.model, amounts(sumOf([e]))].filter(Boolean).join(' · ')}</small>
            </span>
            <span>{dollars(sumOf([e]))}</span>
          </li>
        ))}
      </ul>
      {latest.length > shown && <div className="buttons"><button onClick={() => setShown(shown + AT_ONCE * 5)}>Show older ones ({latest.length - shown})</button></div>}
    </section>
  );
}

function Groups({ title, groups }: { title: string; groups: Group[] }) {
  return (
    <table>
      <thead><tr><th scope="col">{title}</th><th scope="col">Requests</th><th scope="col">Cost</th></tr></thead>
      <tbody>
        {groups.map(({ key, label, sum }) => (
          <tr key={key}>
            <th scope="row">{label}{amounts(sum) && <small>{amounts(sum)}</small>}</th>
            <td>{sum.requests}</td>
            <td>{dollars(sum)}{sum.unknown > 0 && sum.unknown < sum.requests && <small>+ {sum.unknown} not known</small>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
