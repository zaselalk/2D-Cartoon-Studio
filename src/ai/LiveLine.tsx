import { useEffect, useState } from 'react';
import type { AiJob } from '../document/schema';
import { inTime, type Live, sayProgress, slowNote } from './progress';

/** How long something has been under way, counted by the page itself so that it keeps moving while nothing comes. */
export function LiveLine({ since, live, job, less = false, name }: { since: number; live?: Live; job?: AiJob; less?: boolean; name?: string }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  const seconds = Math.max(0, (now - since) / 1000);
  // Most answers are there before this would be of any use.
  if (!live && seconds < 3) return null;
  const slow = live && slowNote(job, less, live, now);
  return (
    // A screen reader would otherwise read it out every second.
    <small className="live" aria-live="off">
      {name && `${name}: `}{live ? sayProgress(live.progress) : 'Waiting for the model'}, {inTime(seconds)}
      {slow && <span className="slow">{slow}</span>}
    </small>
  );
}
