/** How many requests to free models a service still allows today, and the choice to wait when there are none. */
import { useEffect, useState } from 'react';
import { WaitButton } from '../Busy';
import { clock, inTime, isLimited } from './progress';
import { checkFree, useFreeLeft } from './store';
import type { FreeLeft as Left } from './types';

const n = (x: number) => x.toLocaleString('en');
/** From here on it is worth a warning. */
const FEW = 5;

export const sayLeft = ({ remaining, limit, resetsAt }: Left): string => (remaining > 0
  ? `${n(remaining)} of ${n(limit)} free requests left today`
  : `No free requests left today. There are new ones from ${clock(resetsAt)}`);

/** One line about the limit of a free model, or nothing for any other. */
export function FreeLeft({ connection, model, inline }: { connection: string; model: string; /** Inside other text. */ inline?: boolean }) {
  const left = useFreeLeft(isLimited(model) ? connection : undefined);
  const [busy, setBusy] = useState(false);
  if (!left) return null;
  const Line = inline ? 'span' : 'p';
  return (
    <Line className={`free-left ${left.remaining <= FEW ? 'warn' : 'note'}`}>
      {sayLeft(left)}. <WaitButton type="button" className="link" waiting={busy} onClick={async () => { setBusy(true); await checkFree(connection, true).catch(() => {}); setBusy(false); }}>Check again</WaitButton>
    </Line>
  );
}

/** The seconds until a moment, counted down. */
export function useCountdown(until: number | null): number {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    if (until === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
}

const HOUR = 3600;
/** When something is sent by itself, said so that it is clear what has to stay open until then. */
export const sayWhen = (until: number, seconds: number): string => `in ${inTime(seconds, seconds >= HOUR)}${seconds >= HOUR ? `, at ${clock(until)}. Keep this page open` : ''}`;

/** Offers to send a refused request once there is room for it again. */
export function AskToWait({ until, held, onWait, onAnyway }: { until: number; /** Whether the studio itself held it back. */ held: boolean; onWait: () => void; onAnyway: () => void }) {
  const seconds = useCountdown(until);
  return (
    <div className="buttons ask-to-wait">
      <button type="button" className="primary" onClick={onWait}>{seconds === 0 ? 'Send it now' : seconds >= HOUR ? `Wait until ${clock(until)}` : `Wait ${inTime(seconds)}`}</button>
      {held && <button type="button" onClick={onAnyway} title="For accounts without this limit. Otherwise it is refused, which costs nothing.">Send it anyway</button>}
      <small>{seconds === 0 ? 'There should be room again.' : 'Then it is sent by itself, as long as this page stays open.'}</small>
    </div>
  );
}
