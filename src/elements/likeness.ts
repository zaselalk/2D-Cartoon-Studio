/** Finds paintings that came out nearly the same, by comparing them at the size of a few pixels. */
import type { Pixels } from './cutout';

/** The size a picture is shrunk to before it is compared. */
export const TINY = 16;
/** The ground in front is meant to look alike, so only what is above it counts. */
const ROWS = 12;

const brightness = ({ data }: Pixels): number[] => Array.from({ length: TINY * ROWS }, (_, i) => 0.299 * data[i * 4] + 0.587 * data[i * 4 + 1] + 0.114 * data[i * 4 + 2]);
/** How it gets lighter and darker from one spot to the next, which stays when only the colours change. */
const steps = (l: number[]): number[] => l.flatMap((v, i) => [...(i % TINY < TINY - 1 ? [l[i + 1] - v] : []), ...(i < TINY * (ROWS - 1) ? [l[i + TINY] - v] : [])]);

/** From -1 to 1: how far two lists go up and down together. */
function agreement(a: number[], b: number[]): number {
  const mean = (list: number[]) => list.reduce((sum, v) => sum + v, 0) / list.length;
  const [ma, mb] = [mean(a), mean(b)];
  let [ab, aa, bb] = [0, 0, 0];
  a.forEach((v, i) => { ab += (v - ma) * (b[i] - mb); aa += (v - ma) ** 2; bb += (b[i] - mb) ** 2; });
  return aa && bb ? ab / Math.sqrt(aa * bb) : aa === bb ? 1 : 0;
}

/** Whether two pictures, both `TINY` by `TINY`, are nearly the same. */
export function looksAlike(a: Pixels, b: Pixels): boolean {
  const [la, lb] = [brightness(a), brightness(b)];
  if (agreement(steps(la), steps(lb)) > 0.5) return true;
  let difference = 0;
  for (let i = 0; i < TINY * ROWS * 4; i += 1) if (i % 4 < 3) difference += Math.abs(a.data[i] - b.data[i]);
  return difference / (TINY * ROWS * 3) < 20 && agreement(la, lb) > 0.9;
}
