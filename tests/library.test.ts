import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApi } from '../server/index';
import { demoStory } from '../server/providers/demoStory';
import { needsOf, thingsToMake } from '../src/ai/needs';
import { type ScriptReply, scriptWithLibraryReply, storyInputs } from '../src/ai/replies';
import { addAsset, addNewPiece, describeElement, setPieceAt, updateElement } from '../src/document/edit';
import { asDrawn, markFor } from '../src/document/linked';
import { type Element, type ElementOf, type Project, projectSchema } from '../src/document/schema';
import { applyScript, applyStoryboard, plainScript } from '../src/document/storyboard';
import { artToMake, isMade, placesOf, setArt } from '../src/document/takes';
import { starterProject } from '../src/document/templates';
import { elementsOf, findElement } from '../src/elements';
import { evaluate } from '../src/evaluate';
import { bringIn, extended, filesOf, guideItem, itemFrom, linkedTo, renewed, withGuide } from '../src/library/bring';
import { fillFrom, makeNew, picksIn, withoutDropped } from '../src/library/script';
import { byWords, entryOf, having, isItemId, type LibraryEntry, markOf, sameStyle } from '../src/library/items';

const checked = (p: Project | null): Project => projectSchema.parse(p);
const film = (name = 'My film') => starterProject({ name, shape: 'vertical', resolution: 1080 });
const image = (id: string) => ({ id, kind: 'image' as const, file: `${id}.png`, name: id });
const get = <K extends Element['kind']>(p: Project, id: string, kind: K) => { const e = findElement(p, id); if (e?.kind !== kind) throw new Error(`No ${kind}`); return e as ElementOf<K>; };

/** A cartoon whose second place is painted and has a drawn lamp and a painted tree in it. */
function built() {
  let p = film();
  const place = elementsOf(p, 'place')[1].id;
  p = addAsset(addAsset(addAsset(p, image('sky')), image('oak')), image('unused'));
  p = updateElement(p, place, 'place', (e) => ({ ...e, name: 'Old market', about: 'A busy market', base: { kind: 'image', assetId: 'sky', ground: 0.7 }, landmark: 'clock tower' }));
  p = addNewPiece(p, place, { name: 'Oak', about: 'A tall oak', assetId: 'oak' }, 'piece-oak');
  p = addNewPiece(p, place, { name: 'Lamp', about: 'A brass lamp', height: 0.7 }, 'piece-lamp');
  return { p: checked(p), place };
}

describe('saving to the library', () => {
  it('keeps everything about a character and nothing about the cartoon', () => {
    const p = film();
    const [max] = elementsOf(p, 'character');
    const voiced = updateElement(p, max.id, 'character', (e) => ({ ...e, voice: { connection: 'c', model: 'm', voice: 'Puck' }, wears: { hat: 'A straw hat' }, scripted: true }));
    const item = checked(itemFrom(voiced, max.id));
    expect(isItemId(item.id)).toBe(true);
    expect(item.item).toEqual({ kind: 'character', elementId: max.id });
    expect(get(item, max.id, 'character')).toEqual({ ...max, voice: { connection: 'c', model: 'm', voice: 'Puck' }, wears: { hat: 'A straw hat' } });
    expect(elementsOf(item, 'character')).toHaveLength(1);
    expect(item.scenes).toHaveLength(1);
    // It can be shown, played and drawn like any cartoon.
    expect(evaluate(item, 2).characters).toHaveLength(1);
  });

  it('takes along what a place is built from, with only the pictures it needs', () => {
    const { p, place } = built();
    const item = checked(itemFrom(p, place));
    expect(elementsOf(item, 'thing').map((e) => e.name)).toEqual(['Oak', 'Lamp']);
    expect(item.assets.map((a) => a.id)).toEqual(['sky', 'oak']);
    expect(filesOf(item)).toEqual(['sky.png', 'oak.png']);
    expect(item.shape).toBe('vertical');
    expect(entryOf(item, 'now')).toMatchObject({ kind: 'place', name: 'Old market', about: 'A busy market', more: 'clock tower, Oak, Lamp' });
  });

  it('does not keep narrators or words', () => {
    const p = film();
    const text = { id: 'title', kind: 'text' as const, name: 'Title', versions: {}, style: 'title' as const, position: 'top' as const };
    expect(itemFrom({ ...p, elements: [...p.elements, text] }, 'title')).toBeNull();
  });
});

describe('using something from the library', () => {
  it('copies a place with its pieces into another cartoon, and does not mix them up with what is there', () => {
    const { p, place } = built();
    const item = itemFrom(p, place)!;
    const other = checked(film('Other'));
    const { project, id } = bringIn(other, item);
    const next = checked(project);
    const copy = get(next, id, 'place');
    expect(id).not.toBe(place);
    expect(copy.from).toEqual({ item: item.id, mark: markOf(item) });
    expect(copy.pieces.map((x) => findElement(next, x.elementId)?.name)).toEqual(['Oak', 'Lamp']);
    expect(next.assets.map((a) => a.file)).toEqual(['sky.png', 'oak.png']);
    expect(next.scenes).toEqual(other.scenes);
    // A second copy has things and pieces of its own, and shares the pictures.
    const twice = checked(bringIn(next, item).project);
    expect(new Set(elementsOf(twice, 'place').flatMap((e) => e.pieces.map((x) => x.id))).size).toBe(4);
    expect(new Set(twice.elements.map((e) => e.id)).size).toBe(twice.elements.length);
    expect(twice.assets).toHaveLength(2);
  });

  it('leaves a cartoon as it is when the item changes, and says that there is a newer version', () => {
    const p = film();
    const [max] = elementsOf(p, 'character');
    const item = itemFrom(p, max.id)!;
    const first = checked(linkedTo(p, max.id, { id: item.id, mark: markOf(item) }));
    const second = bringIn(film('Second'), item);
    const later = updateElement(item, max.id, 'character', (e) => ({ ...e, look: { ...e.look, top: '#00ff00' } }));
    expect(markOf(later)).not.toBe(markOf(item));
    expect(get(first, max.id, 'character').look.top).toBe(max.look.top);
    expect(get(second.project, second.id, 'character').look.top).toBe(max.look.top);

    // Getting it keeps who it is in the cartoon.
    const renamed = updateElement(second.project, second.id, 'character', (e) => ({ ...e, name: 'Uncle Max' }));
    const updated = bringIn(renamed, later, second.id);
    expect(updated.id).toBe(second.id);
    expect(get(updated.project, second.id, 'character')).toMatchObject({ name: 'Uncle Max', look: { top: '#00ff00' }, from: { mark: markOf(later) } });
    expect(updated.project.elements).toHaveLength(renamed.elements.length);
  });

  it('keeps pieces, and what scenes say about them, when a place is renewed', () => {
    const { p, place } = built();
    const item = itemFrom(p, place)!;
    const scene = p.scenes.find((s) => s.placeId === place)!;
    const moved = setPieceAt({ ...p, scenes: p.scenes.map((s) => (s === scene ? { ...s, pieces: { 'piece-oak': { hidden: true }, 'piece-lamp': { x: 500 } } } : s)) }, scene.id, 'piece-lamp', 0, { x: 700 });
    const lamp = elementsOf(item, 'thing').find((e) => e.name === 'Lamp')!;
    const oak = elementsOf(item, 'thing').find((e) => e.name === 'Oak')!;
    const later = updateElement(updateElement(item, lamp.id, 'thing', (e) => ({ ...e, height: 0.9 })), place, 'place', (e) => ({ ...e, pieces: e.pieces.filter((x) => x.elementId !== oak.id) }));
    const next = checked(bringIn(moved, later, place).project);
    expect(get(next, place, 'place').pieces.map((x) => x.id)).toEqual(['piece-lamp']);
    expect(get(next, lamp.id, 'thing').height).toBe(0.9);
    expect(next.scenes.find((s) => s.id === scene.id)!.pieces).toEqual({ 'piece-lamp': { x: 700 } });
  });

  it('can go back to what a thing looked like before', () => {
    const { p, place } = built();
    const oak = elementsOf(p, 'thing').find((e) => e.name === 'Oak')!;
    const item = itemFrom(p, oak.id)!;
    const later = updateElement(addAsset(item, image('oak-2')), oak.id, 'thing', (e) => ({ ...e, assetId: 'oak-2' }));
    const next = bringIn(p, later, oak.id).project;
    expect(get(next, oak.id, 'thing')).toMatchObject({ assetId: 'oak-2', earlier: [{ assetId: 'oak' }], art: 'painted' });
    expect(get(next, place, 'place').pieces).toHaveLength(2);
    // Taking the same again is not a new version.
    expect(get(bringIn(next, later, oak.id).project, oak.id, 'thing').earlier).toHaveLength(1);
  });

  it('knows a copy that was not changed from one that was', () => {
    const { p, place } = built();
    const item = itemFrom(p, place)!;
    const { project, id } = bringIn(film('Other'), item);
    expect(markOf(itemFrom(project, id)!)).toBe(markOf(item));
    const lamp = elementsOf(project, 'thing').find((e) => e.name === 'Lamp')!;
    expect(markOf(itemFrom(updateElement(project, lamp.id, 'thing', (e) => ({ ...e, name: 'Lantern' })), id)!)).toBe(markOf(item));
    expect(markOf(itemFrom(updateElement(project, lamp.id, 'thing', (e) => ({ ...e, height: 1 })), id)!)).not.toBe(markOf(item));
  });

  it('extends an item into a new one that remembers it', () => {
    const { p, place } = built();
    const item = itemFrom(p, place)!;
    const next = checked(extended(item));
    expect(next.id).not.toBe(item.id);
    expect(next).toMatchObject({ name: 'Old market 2', item: { origin: { id: item.id, name: 'Old market' } } });
    expect(get(next, place, 'place').name).toBe('Old market 2');
    // Changing what is in the library keeps where it came from.
    expect(renewed(next, itemFrom(p, place)!)).toMatchObject({ id: next.id, name: 'Old market', item: { origin: { id: item.id } } });
  });

  it('gives a cartoon the art guide and the style of another', () => {
    const p: Project = { ...film(), style: 'Paper cut-outs', guide: { setting: 'Kandy', look: '', light: '', avoid: '', colors: [{ name: 'gold', hex: '#e8b23c' }] } };
    const item = checked(guideItem(p, 'Kandy look'));
    expect(entryOf(item, 'now')).toMatchObject({ kind: 'guide', name: 'Kandy look', about: 'Kandy', colors: ['#e8b23c'] });
    const next = checked(withGuide(film('Other'), item));
    expect(next).toMatchObject({ style: 'Paper cut-outs', guide: p.guide, guideFrom: { item: item.id, mark: markOf(item) } });
  });
});

describe('finding things', () => {
  const entry = (name: string, about: string, more = ''): LibraryEntry => ({ id: name, kind: 'thing', name, about, more, style: 'Flat', shape: 'square', resolution: 1080, updatedAt: '', mark: '' });
  const all = [entry('Palm tree', 'A tall palm with coconuts'), entry('Royal throne', 'A golden chair with lions'), entry('Ox cart', 'A wooden cart with two wheels', 'wheels'), entry('Oak', 'An old tree')];

  it('finds what a story talks about, the likeliest first', () => {
    expect(byWords('The king sits on his throne under the trees', all).map((e) => e.name)).toEqual(['Royal throne', 'Palm tree', 'Oak']);
    expect(byWords('A rocket to the moon', all)).toEqual([]);
  });
  it('goes by every word that is typed, however short', () => {
    expect(having('tr', all).map((e) => e.name)).toEqual(['Palm tree', 'Oak']);
    expect(having('tall tr', all).map((e) => e.name)).toEqual(['Palm tree']);
  });
  it('tells art styles apart, but not by commas', () => {
    expect(sameStyle({ style: 'Flat, bold ' }, { style: 'flat bold.' })).toBe(true);
    expect(sameStyle({ style: 'Flat' }, { style: 'Watercolour' })).toBe(false);
  });
});

describe('the library on disk', () => {
  let root: string;
  let server: Server;
  let base: string;
  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'studio-'));
    const api = createApi(root, { settingsFolder: join(root, 'settings') });
    server = createServer((req, res) => void api(req, res));
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => {
    await new Promise((done) => server.close(done));
    await rm(root, { recursive: true, force: true });
  });
  const send = (method: string, path: string, body: unknown, type = 'application/json') =>
    fetch(base + path, { method, headers: { 'content-type': type, origin: base }, body: body instanceof Uint8Array ? (body as BodyInit) : JSON.stringify(body) });
  const read = async (path: string) => (await fetch(base + path)).json();

  it('is kept apart from the cartoons, with its own files', async () => {
    const p = film();
    await send('POST', '/projects', p);
    const { file } = await (await send('POST', `/projects/${p.id}/assets`, new Uint8Array([1, 2]), 'image/png')).json();
    const place = elementsOf(p, 'place')[0].id;
    const painted = updateElement({ ...p, assets: [{ id: 'sky', kind: 'image', file, name: 'Sky' }] }, place, 'place', (e) => ({ ...e, base: { kind: 'image', assetId: 'sky', ground: 0.7 } }));
    const item = itemFrom(painted, place)!;
    expect((await send('POST', '/projects', item)).status).toBe(200);
    expect((await send('POST', `/projects/${item.id}/take`, { from: p.id, files: filesOf(item) })).status).toBe(200);
    // Copying it again does no harm.
    expect((await send('POST', `/projects/${item.id}/take`, { from: p.id, files: filesOf(item) })).status).toBe(200);
    expect((await fetch(`${base}/projects/${item.id}/assets/${file}`)).status).toBe(200);

    expect((await read('/projects')).map((x: { id: string }) => x.id)).toEqual([p.id]);
    expect(await read('/library')).toMatchObject([{ id: item.id, kind: 'place', mark: markOf(item) }]);
    expect(await readdir(join(root, 'library'))).toEqual([item.id]);

    // The cartoon can go without taking the item along, and the item can come back after it was deleted.
    await send('DELETE', `/projects/${p.id}`, {});
    expect((await fetch(`${base}/projects/${item.id}/assets/${file}`)).status).toBe(200);
    await send('DELETE', `/projects/${item.id}`, {});
    expect(await read('/library')).toEqual([]);
    await send('POST', `/projects/${item.id}/restore`, {});
    expect(await read('/library')).toHaveLength(1);
    const copy = await (await send('POST', `/projects/${item.id}/duplicate`, {})).json();
    expect(isItemId(copy.id)).toBe(true);
    expect(await read('/library')).toHaveLength(2);
  });

  it('is empty before anything is saved, and refuses a mix of the two', async () => {
    expect(await read('/library')).toEqual([]);
    const p = film();
    const item = itemFrom(p, p.elements[0].id)!;
    expect((await send('POST', '/projects', { ...item, id: 'plain-12345678' })).status).toBe(400);
    expect((await send('POST', '/projects', { ...p, id: 'film-12345678-item' })).status).toBe(400);
    await send('POST', '/projects', item);
    expect((await send('POST', `/projects/${item.id}/take`, { from: p.id, files: ['../../secret.png'] })).status).toBe(404);
    expect((await send('POST', `/projects/${item.id}/take`, { files: 'x' })).status).toBe(400);
  });
});

describe('writing with the library', () => {
  /** The cartoon as the demo writes it, with some of it in the library. */
  function written(offered: Project[], picks?: Parameters<typeof picksIn>[1]) {
    const entries = offered.map((x) => entryOf(x, 'now')!);
    const input = { topic: 'The story of Sigiriya', facts: [], library: entries.map((e) => ({ kind: e.kind, name: e.name, description: e.about })) };
    const reply = demoStory('script', input) as ScriptReply;
    const start = { ...film(), elements: [], brief: input.topic, story: { step: 'idea' as const, tone: '', seconds: 45, script: null } };
    const p = applyScript(start as unknown as Project, reply, 'en', []);
    const chosen = picksIn(p, picks ?? reply.library ?? [], entries);
    return { reply, before: p, p: chosen.reduce((x, { id, entry, pick }) => fillFrom(x, id, offered.find((o) => o.id === entry.id)!, pick.way, { why: pick.why, change: pick.change ?? undefined }), p) };
  }
  const throne = () => {
    let p = addAsset(film(), image('gold'));
    p = { ...p, elements: [...p.elements, { id: 'throne', kind: 'thing', name: 'Throne', about: 'A red throne', height: 1.2, ratio: 1, assetId: 'gold' }] };
    return itemFrom(p, 'throne')!;
  };
  const terrace = () => { const { p, place } = built(); return itemFrom(describeElement(p, place, { name: 'Palace terrace' }), place)!; };
  const king = () => {
    const p = film();
    const [max] = elementsOf(p, 'character');
    return itemFrom(updateElement(p, max.id, 'character', (e) => ({ ...e, name: 'Kashyapa', wears: { top: 'An old coat', hat: 'A cap' }, voice: { connection: 'c', model: 'm', voice: 'Puck' } })), max.id)!;
  };

  it('uses what fits, says why, and does not count it as something to make', () => {
    const { p, before } = written([throne(), terrace()]);
    const script = p.story!.script!;
    const item = script.items!.find((x) => x.name === 'Throne')!;
    expect(markFor(script, item.id)).toMatchObject({ way: 'use', why: 'It is what the story talks about' });
    expect(get(p, item.id, 'thing')).toMatchObject({ about: 'A red throne', assetId: 'gold', height: 1.2 });
    // The writer's words are still there, but what is staged is what it really looks like.
    expect(item.about).toMatch(/golden/);
    expect(asDrawn(p)!.items!.find((x) => x.id === item.id)).toMatchObject({ about: 'A red throne', height: 1.2 });
    const place = script.places!.find((x) => x.name === 'Palace terrace')!;
    expect(asDrawn(p)!.places!.find((x) => x.id === place.id)).toMatchObject({ way: 'pieces', pieces: [{ name: 'Oak' }, { name: 'Lamp' }] });
    const [less, more] = [needsOf(p), needsOf(before)];
    expect(less.places).toBe(more.places - 1);
    // The throne and the two of the terrace: the oak has a picture, the lamp is still to be made.
    expect(thingsToMake(p).map((x) => x.name)).not.toContain('Throne');
    projectSchema.parse(p);
  });

  it('makes something new after all from what the writer wrote, and leaves nothing behind', () => {
    const { p, before } = written([throne(), terrace()]);
    const ids = p.story!.script!.library!.map((m) => m.for);
    const next = ids.reduce(makeNew, p);
    expect(next.elements).toEqual(before.elements);
    expect(next.story!.script!.library!.every((m) => m.way === 'new')).toBe(true);
    expect({ ...next.story!.script!, library: undefined }).toEqual({ ...before.story!.script!, library: undefined });
    expect(needsOf(next)).toEqual(needsOf(before));
  });

  it('extends something: it waits until it was changed, and starts from what there is', () => {
    const item = throne();
    const { p } = written([item], [{ name: 'Throne', item: 1, way: 'extend', why: 'Nearly', change: 'Blue cushions' }]);
    const id = p.story!.script!.items!.find((x) => x.name === 'Throne')!.id;
    expect(isMade(get(p, id, 'thing'))).toBe(false);
    expect(thingsToMake(p).map((x) => x.name)).toContain('Throne');
    const done = setArt(p, id, image('blue'));
    expect(isMade(get(done, id, 'thing'))).toBe(true);
    expect(get(done, id, 'thing')).toMatchObject({ earlier: [{ assetId: 'gold' }], from: { item: item.id } });
  });

  it('gives a character from the library other clothes, and keeps the face and the voice', () => {
    const { p } = written([king()], [{ name: 'King Kashyapa', item: 1, way: 'extend', why: 'Him', change: null }]);
    const mark = p.story!.script!.library![0];
    const e = get(p, mark.for, 'character');
    expect(e.voice?.voice).toBe('Puck');
    expect(asDrawn(p)!.characters.find((c) => c.id === mark.for)!.look).toEqual(e.look);
  });

  it('stages what comes from the library as it is arranged there', () => {
    const { p } = written([throne(), terrace(), king()]);
    const input = { ...plainScript(asDrawn(p)!), shape: p.shape, note: '', host: null };
    const staged = checked(applyStoryboard(p, demoStory('storyboard', input) as never));
    const place = p.story!.script!.places!.find((x) => x.name === 'Palace terrace')!;
    expect(get(staged, place.id, 'place')).toMatchObject({ base: { kind: 'image' }, pieces: get(p, place.id, 'place').pieces });
    expect(artToMake(staged).filter((e) => e.name === 'Throne' && !isMade(e))).toEqual([]);
    expect(placesOf(staged).find((x) => x.place.id === place.id)?.painted).toBe(true);
  });

  it('keeps what the user decided when the script is written again', () => {
    const { p, reply } = written([throne()]);
    const id = p.story!.script!.library![0].for;
    const again = applyScript(makeNew(p, id), reply, 'en', []);
    expect(markFor(again.story!.script, id)?.way).toBe('new');
    expect(picksIn(again, reply.library!, [entryOf(throne(), 'now')!].map((e) => ({ ...e, id: markFor(again.story!.script, id)!.item })))).toEqual([]);
    // Without a throne in it, its copy goes too.
    const without = applyScript(p, { ...reply, items: reply.items.filter((x) => x.name !== 'Throne') }, 'en', []);
    expect(findElement(withoutDropped(without, p.story!.script), id)).toBeUndefined();
  });

  it('forgives a writer who names something that is not there', () => {
    const { p } = written([throne()], [{ name: 'Spaceship', item: 1, way: 'use', why: '', change: null }, { name: 'Throne', item: 7, way: 'use', why: '', change: null }, { name: 'Palace terrace', item: 1, way: 'use', why: '', change: null }]);
    expect(p.story!.script!.library).toBeUndefined();
  });

  it('is asked about the library only when there is one', () => {
    const base = { topic: 'x', tone: '', seconds: 30, language: 'English', shape: 'vertical', telling: null, facts: [], current: null, note: '' };
    expect(storyInputs.script.parse(base).library).toBeUndefined();
    expect(scriptWithLibraryReply.safeParse(demoStory('script', { ...base, library: [] })).success).toBe(true);
  });
});
