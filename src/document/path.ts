/** Reads SVG path data into plain curves, so that everything drawing it agrees and nothing unchecked reaches the picture. */

/** Absolute coordinates only. Quadratic curves and arcs become cubic ones. */
export type Segment = ['M' | 'L', number, number] | ['C', number, number, number, number, number, number] | ['Z'];

const COUNTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7, Z: 0 };
const NUMBER = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?/i;
export const MAX_SEGMENTS = 600;

function commandsIn(d: string): [string, number[]][] {
  const found: [string, number[]][] = [];
  let rest = d;
  const skip = () => { rest = rest.replace(/^[\s,]+/, ''); };
  for (skip(); rest; skip()) {
    const letter = rest[0];
    const count = COUNTS[letter.toUpperCase()];
    if (count === undefined) throw new Error(`"${rest.slice(0, 12)}" is not a path command`);
    rest = rest.slice(1);
    const numbers: number[] = [];
    for (skip(); rest && !/^[a-z]/i.test(rest); skip()) {
      // The two flags of an arc may be written without anything between them.
      const flag = count === 7 && [3, 4].includes(numbers.length % 7);
      const match = (flag ? /^[01]/ : NUMBER).exec(rest)?.[0];
      if (!match) throw new Error(`"${rest.slice(0, 12)}" is not a number`);
      numbers.push(Number(match));
      rest = rest.slice(match.length);
    }
    if (count === 0 ? numbers.length > 0 : numbers.length === 0 || numbers.length % count !== 0) {
      throw new Error(`${letter} needs ${count} numbers, but has ${numbers.length}`);
    }
    if (count === 0) found.push([letter, []]);
    for (let i = 0; i < numbers.length; i += count) {
      // More pairs after a move are lines.
      const name = i > 0 && letter === 'M' ? 'L' : i > 0 && letter === 'm' ? 'l' : letter;
      found.push([name, numbers.slice(i, i + count)]);
    }
    if (found.length > MAX_SEGMENTS) throw new Error('the path has too many parts');
  }
  return found;
}

/** An elliptical arc as cubic curves, after the conversion in the SVG specification. */
function arc(x1: number, y1: number, [rxIn, ryIn, turn, large, sweep]: number[], x2: number, y2: number): Segment[] {
  let [rx, ry] = [Math.abs(rxIn), Math.abs(ryIn)];
  if (rx === 0 || ry === 0) return [['L', x2, y2]];
  if (x1 === x2 && y1 === y2) return [];
  const phi = (turn * Math.PI) / 180;
  const [cos, sin] = [Math.cos(phi), Math.sin(phi)];
  const px = (cos * (x1 - x2) + sin * (y1 - y2)) / 2;
  const py = (-sin * (x1 - x2) + cos * (y1 - y2)) / 2;
  const grow = Math.sqrt(Math.max(1, (px / rx) ** 2 + (py / ry) ** 2));
  rx *= grow;
  ry *= grow;
  const below = (rx * py) ** 2 + (ry * px) ** 2;
  const k = (large === sweep ? -1 : 1) * Math.sqrt(Math.max(0, ((rx * ry) ** 2 - below) / below));
  const [ux, uy] = [(k * rx * py) / ry, (-k * ry * px) / rx];
  const [cx, cy] = [cos * ux - sin * uy + (x1 + x2) / 2, sin * ux + cos * uy + (y1 + y2) / 2];
  const from = Math.atan2((py - uy) / ry, (px - ux) / rx);
  let by = Math.atan2((-py - uy) / ry, (-px - ux) / rx) - from;
  if (sweep && by < 0) by += 2 * Math.PI;
  if (!sweep && by > 0) by -= 2 * Math.PI;
  const steps = Math.max(1, Math.ceil(Math.abs(by) / (Math.PI / 2) - 1e-9));
  const reach = (4 / 3) * Math.tan(by / steps / 4);
  const at = (c: number, s: number): [number, number] => [cx + rx * c * cos - ry * s * sin, cy + rx * c * sin + ry * s * cos];
  return Array.from({ length: steps }, (_, i): Segment => {
    const [a, b] = [from + (by * i) / steps, from + (by * (i + 1)) / steps];
    return ['C',
      ...at(Math.cos(a) - reach * Math.sin(a), Math.sin(a) + reach * Math.cos(a)),
      ...at(Math.cos(b) + reach * Math.sin(b), Math.sin(b) - reach * Math.cos(b)),
      ...(i === steps - 1 ? [x2, y2] as [number, number] : at(Math.cos(b), Math.sin(b)))];
  });
}

/** Throws an Error that says what is wrong with the path. */
export function readPath(d: string): Segment[] {
  const out: Segment[] = [];
  let [x, y, startX, startY] = [0, 0, 0, 0];
  /** The last control point, which the short curve commands mirror. */
  let control: { kind: 'C' | 'Q'; x: number; y: number } | null = null;
  let closed = false;
  const commands = commandsIn(d);
  if (commands[0]?.[0].toUpperCase() !== 'M') throw new Error('the path must start with M');
  for (const [name, raw] of commands) {
    const kind = name.toUpperCase();
    const n = name === kind ? raw : raw.map((v, i) => (
      kind === 'H' ? v + x : kind === 'V' ? v + y : kind === 'A' ? (i === 5 ? v + x : i === 6 ? v + y : v) : v + (i % 2 ? y : x)));
    if (closed && kind !== 'M' && kind !== 'Z') out.push(['M', x, y]);
    closed = false;
    const mirror = (of: 'C' | 'Q'): [number, number] => (control?.kind === of ? [2 * x - control.x, 2 * y - control.y] : [x, y]);
    const cubic = (x1: number, y1: number, x2: number, y2: number, toX: number, toY: number) => {
      out.push(['C', x1, y1, x2, y2, toX, toY]);
      control = { kind: 'C', x: x2, y: y2 };
      [x, y] = [toX, toY];
    };
    const quadratic = (qx: number, qy: number, toX: number, toY: number) => {
      cubic(x + (2 / 3) * (qx - x), y + (2 / 3) * (qy - y), toX + (2 / 3) * (qx - toX), toY + (2 / 3) * (qy - toY), toX, toY);
      control = { kind: 'Q', x: qx, y: qy };
    };
    switch (kind) {
      case 'M':
        [x, y, startX, startY] = [n[0], n[1], n[0], n[1]];
        out.push(['M', x, y]);
        control = null;
        break;
      case 'L': case 'H': case 'V':
        [x, y] = kind === 'L' ? [n[0], n[1]] : kind === 'H' ? [n[0], y] : [x, n[0]];
        out.push(['L', x, y]);
        control = null;
        break;
      case 'C': cubic(n[0], n[1], n[2], n[3], n[4], n[5]); break;
      case 'S': cubic(...mirror('C'), n[0], n[1], n[2], n[3]); break;
      case 'Q': quadratic(n[0], n[1], n[2], n[3]); break;
      case 'T': quadratic(...mirror('Q'), n[0], n[1]); break;
      case 'A':
        out.push(...arc(x, y, n, n[5], n[6]));
        [x, y] = [n[5], n[6]];
        control = null;
        break;
      case 'Z':
        out.push(['Z']);
        [x, y] = [startX, startY];
        control = null;
        closed = true;
        break;
    }
  }
  if (!out.some(([kind]) => kind === 'L' || kind === 'C')) throw new Error('the path draws nothing');
  return out;
}

export const writePath = (segments: Segment[]): string => segments.map(([kind, ...n]) => `${kind}${n.map((v) => +v.toFixed(3)).join(' ')}`).join('');

/** Points close enough together to measure the path by. */
export function pointsOn(segments: Segment[]): [number, number][] {
  const points: [number, number][] = [];
  let [x, y] = [0, 0];
  for (const s of segments) {
    if (s[0] === 'Z') continue;
    if (s[0] === 'C') {
      const [, x1, y1, x2, y2, x3, y3] = s;
      for (let i = 1; i < 16; i += 1) {
        const t = i / 16;
        const u = 1 - t;
        const mix = (a: number, b: number, c: number, d: number) => u ** 3 * a + 3 * u * u * t * b + 3 * u * t * t * c + t ** 3 * d;
        points.push([mix(x, x1, x2, x3), mix(y, y1, y2, y3)]);
      }
      [x, y] = [x3, y3];
    } else [, x, y] = s;
    points.push([x, y]);
  }
  return points;
}

/** Whether a point is inside an outline, which counts as closed. */
function inside([x, y]: [number, number], outline: [number, number][]): boolean {
  let within = false;
  outline.forEach(([bx, by], i) => {
    const [ax, ay] = outline.at(i - 1)!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) within = !within;
  });
  return within;
}

/**
 * Splits a path into areas to fill, each with the outlines to leave out of it: an
 * outline inside another is a hole, and one inside a hole is filled again.
 * Preview, video and page all go by this, as each would find holes in its own way.
 */
export function areasOf(segments: Segment[]): { outline: Segment[]; holes: Segment[] }[] {
  const outlines: Segment[][] = [];
  for (const segment of segments) {
    if (segment[0] === 'M') outlines.push([]);
    outlines.at(-1)!.push(segment);
  }
  const parts = outlines.filter((o) => o.some(([kind]) => kind === 'L' || kind === 'C')).map((outline) => ({ outline, points: pointsOn(outline) }));
  if (parts.length === 1) return [{ outline: parts[0].outline, holes: [] }];
  // The middles of its sides, since the corners of a door stand on the edge of its wall.
  const middles = parts.map(({ points }) => points.map(([x, y], i): [number, number] => {
    const [px, py] = points.at(i - 1)!;
    return [(x + px) / 2, (y + py) / 2];
  }));
  const around = parts.map((_, i) => parts.flatMap(({ points }, j) => (
    i !== j && middles[i].filter((m) => inside(m, points)).length > middles[i].length / 2 ? [j] : [])));
  const areas = new Map(parts.flatMap(({ outline }, i) => (around[i].length % 2 === 0 ? [[i, { outline, holes: [] as Segment[] }] as const] : [])));
  parts.forEach(({ outline }, i) => {
    if (around[i].length % 2 === 0) return;
    // The innermost area around it is the one it is cut from.
    const owner = around[i].filter((j) => areas.has(j)).sort((a, b) => around[b].length - around[a].length)[0];
    areas.get(owner)?.holes.push(...outline);
  });
  return [...areas.values()];
}
