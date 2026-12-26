import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
type Files = Record<string, string>;

const read = (file: string) => readFileSync(join(root, file), 'utf8').replace(/\r\n/g, '\n');
const under = (folder: string) => readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' }).map((f) => posix.join(folder, f.replaceAll('\\', '/')));
/** Everything written about the studio, and the tests it names. */
const all: Files = Object.fromEntries([...readdirSync(root).filter((f) => f.endsWith('.md')), ...under('docs').filter((f) => f.endsWith('.md')), ...under('tests').filter((f) => f.endsWith('.ts'))].map((f) => [f, read(f)]));

const anchorOf = (heading: string) => heading.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
const anchorsIn = (text: string) => new Set(text.split('\n').filter((l) => /^#+ /.test(l)).map((l) => anchorOf(l.replace(/^#+ /, ''))));
/** The cells of every row whose text matches. */
const rowsIn = (text: string, pattern: RegExp) => text.split('\n').filter((l) => pattern.test(l)).map((l) => l.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim()));
const sectionOf = (text: string, heading: string) => text.split(`\n## ${heading}\n`)[1]?.split('\n## ')[0] ?? '';

/** Links to files or headings that are not there. */
function deadLinks(files: Files): string[] {
  return Object.entries(files).filter(([f]) => f.endsWith('.md')).flatMap(([file, text]) =>
    [...text.matchAll(/\]\(([^)\s]+)\)|(?:src|href)="([^"]+)"/g)].map((m) => m[1] ?? m[2]).filter((to) => !/^[a-z]+:/i.test(to)).filter((to) => {
      const [path, anchor] = decodeURI(to).split('#');
      const target = path ? posix.join(posix.dirname(file), path) : file;
      if (files[target] === undefined && !existsSync(join(root, target))) return true;
      return !!anchor && files[target] !== undefined && !anchorsIn(files[target]).has(anchor);
    }).map((to) => `${file}: ${to}`));
}

/** Totals at the top of the requirements that do not fit the lists below them. */
function wrongTotals(files: Files): string[] {
  const text = files['docs/requirements.md'];
  const [done, planned] = [sectionOf(text, 'Implemented'), sectionOf(text, 'To be implemented')];
  const built = rowsIn(done, /^\| ✅ \| F\d/);
  const tested = built.filter((r) => r[3] === 'Tests').length;
  return [
    `| ${built.length}, in ${done.match(/^### F\d/gm)?.length} features |`,
    `| ${rowsIn(planned, /^\| ⬜ \| R\d/).length}, in ${planned.match(/^#### R\d/gm)?.length} items`,
    `Of the ${built.length}, ${tested} have at least one automatic test, and ${built.length - tested} can only`,
  ].filter((said) => !text.includes(said)).map((said) => `should say: ${said}`);
}

/** Finished features whose folder and entry in the requirements differ, or that name a test that is not there. */
function unlike(files: Files): string[] {
  const listed = rowsIn(sectionOf(files['docs/requirements.md'], 'Implemented'), /^\| ✅ \| F\d/);
  const faults: string[] = [];
  const found = new Set<string>();
  for (const file of Object.keys(files).filter((f) => /^docs\/features\/[^/]+\/requirement\.md$/.test(f))) {
    if (!files[file].includes('**Status:** ✅ Implemented')) continue;
    const folder = posix.dirname(file);
    const number = posix.basename(folder).slice(0, 2);
    const validation = files[`${folder}/validation.md`] ?? '';
    const own = rowsIn(files[file], /^\| F\d/);
    if (own.length === 0 || files[`${folder}/plan.md`] === undefined) faults.push(`${folder}: something is missing`);
    let current = '';
    const named = rowsIn(sectionOf(validation, 'Automatic tests'), /\]\(.*tests\//).map(([id, link, names]) => ({ id: current = id || current, link, names }));
    for (const { id, link, names } of named) {
      const test = files[/tests\/[\w.]+/.exec(link)![0]]?.replaceAll("\\'", "'") ?? '';
      for (const name of names.replaceAll('\\|', '|').split('<br>')) if (![`'${name}'`, `"${name}"`, `\`${name}\``].some((x) => test.includes(x))) faults.push(`${id}: no test "${name}"`);
    }
    const byHand = new Set(rowsIn(sectionOf(validation, 'Checks by hand'), /^\| F\d/).map(([id]) => id));
    for (const [id, what] of own) {
      found.add(id);
      const entry = listed.find((r) => r[1] === id);
      const hasTest = named.some((n) => n.id === id);
      if (!id.startsWith(`F${number}.`)) faults.push(`${id}: is in folder ${number}`);
      if (entry?.[2] !== what) faults.push(`${id}: the requirements say something else`);
      if (entry && (entry[3] === 'Tests') !== hasTest) faults.push(`${id}: "Checked by" is wrong`);
      if (!hasTest && !byHand.has(id)) faults.push(`${id}: nothing checks it`);
    }
    for (const id of [...named.map((n) => n.id), ...byHand]) if (!own.some((r) => r[0] === id)) faults.push(`${id}: is checked but not required`);
  }
  return [...faults, ...listed.filter((r) => !found.has(r[1])).map((r) => `${r[1]}: has no folder`)];
}

/** The documents with one thing changed, to see that a fault is found. */
function changed(file: string, from: string | RegExp, to: string): Files {
  const text = all[file].replace(from, to);
  expect(text).not.toBe(all[file]);
  return { ...all, [file]: text };
}
const requirements = 'docs/requirements.md';
const queue = 'docs/features/15-work-queue';

describe('the documents', () => {
  it('link only to files and headings that exist', () => {
    expect(deadLinks(all)).toEqual([]);
    expect(deadLinks(changed('docs/vision.md', '(roadmap.md)', '(gone.md)'))).toEqual(['docs/vision.md: gone.md']);
    expect(deadLinks(changed('docs/vision.md', '(roadmap.md)', '(roadmap.md#gone)'))).toEqual(['docs/vision.md: roadmap.md#gone']);
  });

  it('count the requirements correctly', () => {
    expect(wrongTotals(all)).toEqual([]);
    expect(wrongTotals(changed(requirements, /^\| ✅ \| F01\.1 .*\n/m, ''))).toHaveLength(2);
    expect(wrongTotals(changed(requirements, /^\| ⬜ \| R4\.1 .*\n/m, ''))).toHaveLength(1);
  });

  it('say the same in the requirements and in the folder of each feature', () => {
    expect(unlike(all)).toEqual([]);
    expect(unlike(changed(requirements, '| F15.3 | A place', '| F15.3 | Some place'))).toEqual(['F15.3: the requirements say something else']);
    expect(unlike(changed(requirements, /(\| F15\.3 \|.*)Tests/, '$1Hand'))).toEqual(['F15.3: "Checked by" is wrong']);
    expect(unlike(changed(`${queue}/requirement.md`, /^\| F15\.10 .*\n/m, ''))).toEqual(['F15.10: is checked but not required', 'F15.10: has no folder']);
    expect(unlike(changed(`${queue}/validation.md`, /^\| F15\.10 .*\n/m, ''))).toEqual(['F15.10: nothing checks it']);
  });

  it('name only tests that exist', () => {
    expect(unlike(changed(`${queue}/validation.md`, 'stops only the service that refuses everything', 'makes coffee'))).toEqual(['F15.6: no test "makes coffee"']);
  });
});
