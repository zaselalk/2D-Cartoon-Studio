/** Shows what AI has been used for and what it cost. */
import { useEffect, useState } from 'react';
import { loadUsage, whenAiUsed } from '../api';
import { Dialog } from '../Dialog';
import type { AiJob } from '../document/schema';
import { JOBS } from './ChooseModel';
import { plural } from './suggest';
import type { UsageEntry } from './types';
import { exactDollars, type Group, groupUsage, type Period, PERIODS, type Sum, sumOf, within } from './usage';

const LATEST = 30;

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

const titleOf = (job: string) => JOBS[job as AiJob]?.title ?? job;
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
  const [showing, setShowing] = useState(false);
  if (!value?.length) return null;
  const sum = sumOf(value);
  return (
    <small>
      This cartoon so far: {plural(sum.requests, 'request')}, {sum.unknown === sum.requests ? 'price not known' : dollars(sum)}
      {sum.unknown > 0 && sum.unknown < sum.requests && `, not counting ${sum.unknown} whose price is not known`}.{' '}
      <button type="button" className="link" onClick={() => setShowing(true)}>See all AI usage</button>
      {showing && <UsageDialog onClose={() => setShowing(false)} />}
    </small>
  );
}

export function UsageDialog({ onClose }: { onClose: () => void }) {
  const { value, error } = useUsage();
  const [period, setPeriod] = useState<Period>('month');
  const entries = value && within(value, period);
  return (
    <Dialog title="AI usage" onClose={onClose} wide>
      {error && <p className="bad" role="alert">{error}</p>}
      {!value && !error && <p className="note">Loading…</p>}
      {entries && (
        <div className="usage">
          <fieldset className="aims">
            <legend>Show</legend>
            {(Object.keys(PERIODS) as Period[]).map((key) => (
              <label key={key}><input type="radio" name="period" checked={period === key} onChange={() => setPeriod(key)} />{PERIODS[key]}</label>
            ))}
          </fieldset>
          {entries.length === 0 ? <p className="note">No AI requests {value.length ? 'in this time' : 'yet'}. The demo is not counted.</p> : <Report entries={entries} />}
        </div>
      )}
    </Dialog>
  );
}

function Report({ entries }: { entries: UsageEntry[] }) {
  const sum = sumOf(entries);
  const latest = entries.toSorted((a, b) => b.at.localeCompare(a.at)).slice(0, LATEST);
  return (
    <>
      <div className="usage-total">
        <b>{dollars(sum)}</b>
        <span>{plural(sum.requests, 'request')}</span>
        <small>{amounts(sum)}</small>
      </div>
      {sum.estimated > 0 && (
        <p className="note">
          {sum.estimated === sum.usd ? 'This is' : `${exactDollars(sum.estimated)} of this is`} worked out from list prices, because the service does not say what it charged.
          What a free plan covers costs you nothing, so your bill may be lower.
        </p>
      )}
      {sum.unknown > 0 && <p className="note">The price of {plural(sum.unknown, 'request')} is not known, so {sum.unknown === 1 ? 'it is' : 'they are'} not in the total.</p>}
      <Groups title="Cartoon" groups={groupUsage(entries, (e) => (e.project ? { key: e.project.id, label: e.project.name } : { key: '', label: 'Trying out models' }))} />
      <Groups title="Model" groups={groupUsage(entries, (e) => ({ key: `${e.service ?? ''}/${e.model}`, label: e.service ? `${e.model} (${e.service})` : e.model }))} />
      <Groups title="Job" groups={groupUsage(entries, (e) => ({ key: e.job, label: titleOf(e.job) }))} />
      <details>
        <summary>Latest requests</summary>
        <ul className="usage-latest">
          {latest.map((e, i) => (
            <li key={`${e.at}/${i}`}>
              <span>
                {titleOf(e.job)}{e.project ? ` for ${e.project.name}` : ', trying it out'}
                {e.ended && <em> {e.ended === 'cancelled' ? 'Cancelled' : 'No usable answer'}</em>}
                <small>{new Date(e.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })} · {[e.model, amounts(sumOf([e]))].filter(Boolean).join(' · ')}</small>
              </span>
              <span>{dollars(sumOf([e]))}</span>
            </li>
          ))}
        </ul>
      </details>
    </>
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
