/** Turns what AI answers into project content, forgiving whatever a model gets slightly wrong. */
import type { AdditionsReply, DISTANCES, ItemsReply, Move, Place, PlainScript, SceneReply, ScriptReply, Show, ShowingReply, StoryboardReply, StoryInput } from '../ai/replies';
import { elementsOf, findElement, isSpeaker, KINDS } from '../elements';
import { placeOf as placeIn } from '../elements/place';
import { shapeOf } from '../elements/thing';
import { DEPTH_LENGTH, PERSON } from '../elements/world';
import { wideReach, wideWidth } from '../evaluate';
import { canFollow, clampDepth, STAGE_RANGE } from './edit';
import { usedFacts } from './facts';
import { askedFrom, guideFrom, sightFrom, withoutLandmark } from './guide';
import { clipDuration, estimateSpeech, layoutScene, type PlacedClip } from './layout';
import { asDrawn, entriesOf } from './linked';
import type {
  Character, Clip, ClipOf, Element, ElementOf, Fact, Look, Piece, Placed, PlaceElement, Project, Scene, Script, ScriptItem, ScriptPlace, Sounds, Story,
} from './schema';
import { makeCharacter, makePlace, NEW_LINE, newId, UNTITLED } from './templates';

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));
const round = (v: number) => Math.round(v * 1000) / 1000;
const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const setStory = (p: Project, change: Partial<Story>): Project => (p.story ? { ...p, story: { ...p.story, ...change } } : p);
export const setScript = (p: Project, change: (script: Script) => Script): Project =>
  (p.story?.script ? setStory(p, { script: change(p.story.script) }) : p);

// --- Script ------------------------------------------------------------------

const HEIGHTS = { child: 0.68, teen: 0.88, adult: 1 };
/** The tallest a thing can look and still be seen whole, compared with an adult. */
const TALLEST = 2.6;

function lookFrom(reply: ScriptReply['characters'][number]): Look {
  const usual = makeCharacter('').look;
  const color = (value: string, fallback: string) => {
    const hex = value.trim().replace(/^#?([0-9a-f])([0-9a-f])([0-9a-f])$/i, '#$1$1$2$2$3$3').replace(/^#?/, '#').toLowerCase();
    return /^#[0-9a-f]{6}$/.test(hex) ? hex : fallback;
  };
  return {
    skin: color(reply.skin, usual.skin), hair: color(reply.hair, usual.hair), hairStyle: reply.hairStyle,
    top: color(reply.top, usual.top), bottom: color(reply.bottom, usual.bottom), shoes: color(reply.shoes, usual.shoes),
    build: reply.build, height: HEIGHTS[reply.age], glasses: reply.glasses, beard: reply.beard && reply.age === 'adult',
  };
}

/** Things, pictures and words, with their scenes as numbers from 1. Those that were there before keep their ids. */
function itemsFrom(reply: ItemsReply['items'], before: ScriptItem[], facts: Fact[], sceneIds: string[], idFor: (kind: ScriptItem['kind'], name: string) => string | undefined): ScriptItem[] {
  const items: ScriptItem[] = [];
  for (const { kind, name, description, height, style, scenes, facts: used, view, why } of reply) {
    const words = name.trim().slice(0, kind === 'text' ? 300 : 80);
    if (!words || items.some((x) => x.kind === kind && same(x.name, words))) continue;
    items.push({
      id: before.find((x) => x.kind === kind && same(x.name, words))?.id ?? idFor(kind, words) ?? newId(),
      kind, name: words, about: kind === 'text' ? '' : description.trim().slice(0, 1000),
      ...(kind === 'thing' ? { height: clamp(height ?? 0.5, 0.05, TALLEST) } : {}), ...(kind === 'text' ? { style: style ?? 'title' } : {}),
      scenes: [...new Set(scenes.flatMap((n) => sceneIds[Math.round(n) - 1] ?? []))],
      facts: factIds(used, facts),
      ...(kind === 'thing' && view ? { view } : {}), ...(kind !== 'text' && why.trim() ? { why: why.trim().slice(0, 300) } : {}),
    });
  }
  return items;
}
const factIds = (numbers: number[], facts: Fact[]) => [...new Set(numbers.flatMap((n) => facts[Math.round(n) - 1]?.id ?? []))];

function placesFrom(reply: ScriptReply, before: ScriptPlace[], items: ScriptItem[]): ScriptPlace[] {
  const places: ScriptPlace[] = [];
  const add = ({ name, description, build, why, pieces: listed, ...sight }: ScriptReply['places'][number]) => {
    const old = before.find((x) => same(x.name, name));
    // Made on its own, the landmark would stand in front of the place rather than be it.
    const pieces = withoutLandmark(listed, sight.landmark);
    places.push({
      id: old?.id ?? newId(), name: name.trim().slice(0, 80), about: description.trim().slice(0, 1000), way: build === 'pieces' && pieces.length > 0 ? 'pieces' : 'picture', why: why.trim().slice(0, 300),
      pieces: pieces.filter((x, i) => pieces.findIndex((y) => same(y.name, x.name)) === i).slice(0, 8).map((x) => ({
        // The same rock in two places, or also used on its own, is made only once.
        id: [...items.filter((i) => i.kind === 'thing'), ...places.flatMap((y) => y.pieces), ...old?.pieces ?? []].find((y) => same(y.name, x.name))?.id ?? newId(),
        name: x.name.trim().slice(0, 80), about: x.description.trim().slice(0, 1000), height: clamp(x.height, 0.05, TALLEST), view: x.view,
      })),
      ...sightFrom(sight),
    });
  };
  for (const place of reply.places) if (!places.some((x) => same(x.name, place.name))) add(place);
  // A scene set somewhere that was not listed says what that looks like in its own words.
  for (const { place, title } of reply.scenes) {
    if (!places.some((x) => same(x.name, place) || same(x.about, place))) add({ name: place.length <= 40 ? place : title, description: place, build: 'one picture', why: '', landmark: null, scale: null, view: 'level', light: '', pieces: [] });
  }
  return places;
}

const soundsFrom = ({ gender, tone }: ScriptReply['characters'][number]['sounds']): { sounds?: Sounds } => {
  const said = { ...(gender === 'any' ? {} : { gender }), ...(tone.trim() ? { tone: tone.trim().slice(0, 80) } : {}) };
  return Object.keys(said).length ? { sounds: said } : {};
};
/** How someone should sound, as one phrase. */
const soundsAs = (s: Sounds | undefined) => { const said = [s?.gender, s?.tone].filter(Boolean).join(', '); return said ? { voice: said } : {}; };

/** People, lines, places and things that carry over from the script before keep their ids, and with them their voices and pictures. */
export function scriptFrom(reply: ScriptReply, before: Script | null, facts: Fact[] = []): Script {
  const characters = reply.characters
    .filter((c, i, all) => all.findIndex((x) => same(x.name, c.name)) === i)
    .map((c) => {
      const [top, hat] = [c.clothes?.trim().slice(0, 300), c.hat?.trim().slice(0, 300)];
      return {
        id: before?.characters.find((x) => same(x.name, c.name))?.id ?? newId(),
        name: c.name.slice(0, 80), about: c.about.slice(0, 500), look: lookFrom(c), ...soundsFrom(c.sounds), ...(top || hat ? { wears: { ...(top ? { top } : {}), ...(hat ? { hat } : {}) } } : {}),
      };
    });
  const narrator = reply.narrator && !characters.some((c) => same(c.name, reply.narrator!.name))
    ? { id: before?.narrator?.id ?? newId(), name: reply.narrator.name.slice(0, 80), about: reply.narrator.about.slice(0, 500), ...soundsFrom(reply.narrator.sounds) } : undefined;
  const speakers = [...characters, ...(narrator ? [narrator] : [])];
  const spoken = before?.scenes.flatMap((s) => s.lines) ?? [];
  const reuse = (speakerId: string, text: string) => {
    const at = spoken.findIndex((l) => l.elementId === speakerId && l.text === text);
    return at < 0 ? newId() : spoken.splice(at, 1)[0].id;
  };
  const sceneIds = reply.scenes.map(() => newId());
  const places = placesFrom(reply, before?.places ?? [], []);
  const earlier = [...before?.scenes ?? []];
  const scenes = reply.scenes.map((s, i) => {
    const place = places.find((x) => same(x.name, s.place) || same(x.about, s.place))!;
    const at = earlier.findIndex((x) => x.placeId === place.id || x.place === place.about);
    if (at >= 0) [{ id: sceneIds[i] }] = earlier.splice(at, 1);
    return {
      id: sceneIds[i], title: s.title.slice(0, 200), place: place.about, placeId: place.id,
      lines: s.lines.flatMap((line) => {
        const who = speakers.find((c) => same(c.name, line.character));
        const text = line.text.slice(0, 2000);
        const used = factIds(line.facts, facts);
        return who ? [{ id: reuse(who.id, text), elementId: who.id, text, ...(used.length ? { facts: used } : {}) }] : [];
      }),
    };
  });
  const pieceId = (kind: ScriptItem['kind'], name: string) => (kind === 'thing' ? places.flatMap((x) => x.pieces).find((x) => same(x.name, name))?.id : undefined);
  const items = itemsFrom(reply.items, before?.items ?? [], facts, sceneIds, pieceId);
  const script: Script = { title: reply.title.slice(0, 80), telling: reply.telling, ...(narrator ? { narrator } : {}), characters, items, places, scenes };
  const ids = new Set(before?.library ? entriesOf(script).map((x) => x.id) : []);
  const library = before?.library?.filter((m) => ids.has(m.for));
  return { ...script, asked: askedFrom(reply.asked, script), ...(library?.length ? { library } : {}) };
}

/** A new script takes its title as the cartoon's name, unless the cartoon already has one. */
export function applyScript(p: Project, reply: ScriptReply, language: string, facts: Fact[] = usedFacts(p)): Project {
  const script = scriptFrom(reply, p.story?.script ?? null, facts);
  return {
    ...setStory(p, { script, step: 'script' }),
    name: p.name === UNTITLED ? script.title : p.name,
    guide: guideFrom(reply.guide),
    ...(p.languages[0] === language ? {} : { languages: [language, ...p.languages.filter((l) => l !== language)] }),
    activeLanguage: language,
  };
}

/** Adds the things in a script that was written before things were part of them. Its lines stay as they are. */
export const applyItems = (p: Project, reply: ItemsReply): Project => setScript(p, (script) => ({
  ...script,
  items: itemsFrom(reply.items, script.items ?? [], usedFacts(p), script.scenes.map((s) => s.id), (kind, name) =>
    // Something the user already added by hand is not needed a second time.
    p.elements.find((e) => e.kind === kind && same(e.kind === 'text' ? e.versions[p.languages[0]]?.text ?? '' : e.name, name))?.id),
}));

export const speakersIn = (script: Script) => [...script.characters, ...(script.narrator ? [script.narrator] : [])];

/** The script with names in place of ids, as AI reads it. */
export function plainScript(script: Script, facts: Fact[] = []): PlainScript {
  const name = (id: string) => speakersIn(script).find((c) => c.id === id)?.name ?? '';
  const numbers = (ids: string[] | undefined) => (ids ?? []).flatMap((id) => { const n = facts.findIndex((f) => f.id === id); return n < 0 ? [] : [n + 1]; });
  return {
    narrator: script.narrator ? { name: script.narrator.name, about: script.narrator.about, ...soundsAs(script.narrator.sounds) } : null,
    characters: script.characters.map(({ name: n, about, wears, sounds }) => ({ name: n, about, ...soundsAs(sounds), ...(wears?.top ? { clothes: wears.top } : {}), ...(wears?.hat ? { hat: wears.hat } : {}) })),
    items: (script.items ?? []).filter((x) => x.name.trim()).map((x) => plainItem(x, script.scenes.map((s) => s.id), numbers(x.facts))),
    places: (script.places ?? []).filter((x) => script.scenes.some((s) => s.placeId === x.id)).map((x) => ({
      name: x.name, description: x.about, build: x.way === 'pieces' ? 'pieces' as const : 'one picture' as const,
      landmark: x.landmark, scale: x.scale, view: x.view, light: x.light, pieces: x.pieces.filter((y) => y.name.trim()).map((y) => ({ name: y.name, description: y.about, height: y.height, view: y.view })),
    })),
    scenes: script.scenes.map((s) => ({
      title: s.title, place: script.places?.find((x) => x.id === s.placeId)?.name ?? s.place,
      lines: spokenLines(s).map((l) => ({ character: name(l.elementId), text: l.text, facts: numbers(l.facts) })),
    })),
  };
}
export const plainItem = (x: ScriptItem, sceneIds: string[], facts: number[] = []): PlainScript['items'][number] => ({
  kind: x.kind, name: x.name, description: x.about, height: x.height ?? null, style: x.style ?? null, scenes: x.scenes.flatMap((id) => { const n = sceneIds.indexOf(id); return n < 0 ? [] : [n + 1]; }), facts,
  ...(x.view ? { view: x.view } : {}), ...(x.why ? { why: x.why } : {}),
});

/** Who explains it all to us, if anyone does. */
export const hostOf = ({ telling, narrator, characters }: Script) =>
  (!narrator && (telling === 'hosted' || (telling === undefined && characters.length === 1)) ? characters[0] : undefined);

/** Lines left empty in the script are not staged. */
export const spokenLines = (scene: Script['scenes'][number]) => scene.lines.filter((l) => l.text.trim());

export const scriptSeconds = (script: Script) =>
  script.scenes.reduce((sum, s) => sum + 1 + spokenLines(s).reduce((t, l) => t + estimateSpeech(l.text) + 0.4, 0), 0);

/** Whether a script came out much shorter or longer than asked for. */
export function lengthGap(script: Script, seconds: number): 'short' | 'long' | null {
  const ratio = scriptSeconds(script) / seconds;
  return ratio < 0.8 ? 'short' : ratio > 1.2 ? 'long' : null;
}

/** The things a script needs a picture of: its own, and the pieces of places that are built from them. */
export function thingsIn(script: Script): (Pick<ElementOf<'thing'>, 'id' | 'name' | 'height' | 'view' | 'why'> & { about: string })[] {
  const things: (Pick<ScriptItem, 'id' | 'name' | 'about' | 'height' | 'view' | 'why'>)[] = [
    ...(script.items ?? []).filter((x) => x.kind === 'thing' && x.name.trim()),
    ...(script.places ?? []).filter((x) => x.way === 'pieces' && script.scenes.some((s) => s.placeId === x.id)).flatMap((x) => x.pieces.filter((y) => y.name.trim())),
  ];
  return things.filter((x, i) => things.findIndex((y) => y.id === x.id) === i).map(({ id, name, about, height = 0.5, view, why }) => ({ id, name, about, height, ...(view ? { view } : {}), ...(why ? { why } : {}) }));
}

/** Changes what a place looks like, in every scene set there. */
export const describePlace = (script: Script, sceneId: string, place: string): Script => {
  const placeId = script.scenes.find((s) => s.id === sceneId)?.placeId;
  return {
    ...script,
    ...(placeId ? { places: script.places?.map((x) => (x.id === placeId ? { ...x, about: place } : x)) } : {}),
    scenes: script.scenes.map((s) => (s.id === sceneId || (placeId && s.placeId === placeId) ? { ...s, place } : s)),
  };
};

/** Sets a scene somewhere else: in a place there is, or with null in a new one. */
export function setScenePlace(script: Script, sceneId: string, placeId: string | null): Script {
  const place: ScriptPlace = script.places?.find((x) => x.id === placeId) ?? { id: newId(), name: `Place ${(script.places?.length ?? 0) + 1}`, about: '', way: 'picture', why: '', pieces: [] };
  return {
    ...script,
    places: script.places?.includes(place) ? script.places : [...script.places ?? [], place],
    scenes: script.scenes.map((s) => (s.id === sceneId ? { ...s, placeId: place.id, place: place.about } : s)),
  };
}

// --- Storyboard --------------------------------------------------------------

const ACROSS: Record<Project['shape'], number[]> = {
  vertical: [0.04, 0.27, 0.5, 0.73, 0.96],
  square: [0.04, 0.27, 0.5, 0.73, 0.96],
  widescreen: [0.15, 0.33, 0.5, 0.67, 0.85],
};
const MIDDLE = 960;
/** Far enough out that a wide shot of the middle does not show someone waiting to come in. */
const OFF_STAGE: Record<Project['shape'], number> = { vertical: 480, square: 580, widescreen: 1090 };
const CLOSEST = 110;
const UNITS_PER_SECOND = 330;
/** Seconds a scene is seen as a whole before anyone is looked at more closely. */
const OPENING = 1.2;

function placeToX(shape: Project['shape'], place: Place): number {
  if (place === 'off left') return MIDDLE - OFF_STAGE[shape];
  if (place === 'off right') return MIDDLE + OFF_STAGE[shape];
  const [min, max] = STAGE_RANGE[shape];
  const at = ACROSS[shape][(PLACES_ACROSS as readonly Place[]).indexOf(place)];
  return Math.round(min + (max - min) * at);
}
const isOff = (place: Place | null) => place === 'off left' || place === 'off right';

/** Moves people apart when several were put on the same spot. */
function spreadOut(shape: Project['shape'], cast: Placed[]): Placed[] {
  const [min, max] = STAGE_RANGE[shape];
  const inView = cast.filter((c) => c.x >= min && c.x <= max).sort((a, b) => a.x - b.x);
  if (inView.every((c, i) => i === 0 || c.x - inView[i - 1].x >= CLOSEST)) return cast;
  const gap = (max - min) / inView.length;
  return cast.map((c) => {
    const at = inView.indexOf(c);
    return at < 0 ? c : { ...c, x: Math.round(min + gap * (at + 0.5)) };
  });
}

/** Lines of a scene, for directions that go by their number. */
type Lines = { id: string }[];

const startWith = (lines: Lines, n: number, delay: number): Clip['start'] => {
  const line = lines[Math.round(n) - 1];
  const at = round(clamp(delay, 0, 30));
  return line ? { at, line: line.id } : { at };
};

/** What can be seen from side to side in a wide shot, which follows the people unless it is held in one place. */
function inView(shape: Project['shape'], people: Placed[], held?: number): [number, number] {
  const xs = people.map((c) => c.x);
  const middle = held ?? (shape === 'widescreen' || xs.length === 0 ? MIDDLE : (Math.min(...xs) + Math.max(...xs)) / 2);
  // Once a background is painted, the picture may have to stay closer to its middle.
  const closer = clamp(middle, MIDDLE - wideReach(shape), MIDDLE + wideReach(shape));
  const half = wideWidth(shape) / 2;
  return [Math.max(middle, closer) - half, Math.min(middle, closer) + half];
}

/** As close to the middle as a wide shot can look with everybody whole in it, if it can. */
function middleWith(shape: Project['shape'], people: Placed[]): number | undefined {
  const xs = people.map((c) => c.x);
  const room = wideWidth(shape) / 2 - CLOSEST;
  const [least, most] = [Math.max(...xs) - room, Math.min(...xs) + room];
  return least > most ? undefined : Math.round(clamp(MIDDLE, least, most));
}

/** Where the thing is that something so high up at a place sits or stands on, if there is one. */
type Under = (at: Place, y: number) => number | undefined;

/** Where things, pictures and words are in a scene, and the clips that bring them in, move them and take them away. */
function stageItems(p: Project, lines: Lines, shows: Show[], moves: Move[], find: (name: string) => Element | undefined, [from, to]: [number, number], place: PlaceElement | undefined): { placed: Placed[]; clips: Clip[]; changed: Element[]; under: Under } {
  const placed: Placed[] = [];
  const asked = new Map<string, Place>();
  const clips: Clip[] = [];
  const changed = new Map<string, Element>();
  /** Something wide has to wait further out to be out of view, and stand further in to be seen whole. */
  const spot = (e: ElementOf<'thing'>, place: Place, size: number) => {
    const x = placeToX(p.shape, place);
    // How wide it turns out is not known before it is made.
    const half = (e.height * PERSON * size * Math.max(e.assetId || e.drawing ? 0 : isOff(place) ? 2 : 1, shapeOf(p, e))) / 2;
    const at = place === 'off left' ? x - half : place === 'off right' ? x + half : half * 2 > to - from ? (from + to) / 2 : clamp(x, from + half, to - half);
    return Math.round(clamp(at, -600, 2600));
  };
  const seat = (e: Element, show?: Show) => {
    if (placed.some((c) => c.elementId === e.id)) return;
    const { place = null, facing = null, lift = null, size = null, front = null } = show ?? {};
    if (e.kind !== 'thing') {
      placed.push({ elementId: e.id, x: MIDDLE, facing: 'right', ...(e.kind === 'picture' && front === false ? { layer: 'behind' as const } : {}) });
      return;
    }
    const scale = round(clamp(size ?? 1, 0.05, Math.max(1, TALLEST / e.height)));
    const y = Math.round(clamp(lift ?? 0, 0, 3) * PERSON);
    asked.set(e.id, place ?? 'center');
    placed.push({
      elementId: e.id, x: spot(e, place ?? 'center', scale), facing: facing ?? 'right', ...(y ? { y } : {}), ...(scale === 1 ? {} : { scale }), ...(front ? { layer: 'front' as const } : {}),
    });
  };
  for (const show of shows) {
    const e = find(show.item);
    if (!e) continue;
    seat(e, show);
    if (e.kind === 'picture' && show.motion) changed.set(e.id, { ...e, motion: show.motion });
    if (e.kind === 'text' && show.position) changed.set(e.id, { ...e, position: show.position });
    const start = startWith(lines, show.line, show.delay);
    const last = show.until === null ? undefined : lines[Math.round(show.until) - 1];
    const until = last && Math.round(show.until!) > Math.round(show.line) ? { line: last.id } : {};
    // There from beginning to end without any fuss needs no clip.
    if (start.line === undefined && start.at === 0 && show.enter === 'none' && until.line === undefined && show.exit === 'none') continue;
    clips.push({ id: newId(), type: 'show', elementId: e.id, start, duration: 3, enter: show.enter, exit: show.exit, until });
  }
  for (const { item, line, delay, seconds, to: goal, lift, size } of moves) {
    const e = find(item);
    if (e?.kind !== 'thing' || (goal === null && lift === null && size === null)) continue;
    // What stands in the background moves there.
    const piece = placed.some((c) => c.elementId === e.id) ? undefined : place?.pieces.find((x) => x.elementId === e.id);
    if (!piece) seat(e);
    const toScale = size === null ? undefined : round(clamp(size, 0.05, Math.max(1, TALLEST / e.height)));
    clips.push({
      id: newId(), type: 'move', ...(piece ? { elementId: place!.id, pieceId: piece.id } : { elementId: e.id }), start: startWith(lines, line, delay), duration: round(clamp(seconds, 0.2, 30)),
      ...(goal === null ? {} : { toX: spot(e, goal, toScale ?? piece?.scale ?? placed.find((c) => c.elementId === e.id)?.scale ?? 1) }), ...(lift === null ? {} : { toY: Math.round(clamp(lift, 0, 3) * PERSON) }), ...(toScale === undefined ? {} : { toScale }),
    });
  }
  const under: Under = (at, y) => placed.filter((c) => asked.get(c.elementId) === at && (c.y ?? 0) < y).sort((a, b) => (a.y ?? 0) - (b.y ?? 0))[0]?.x;
  // Each thing was moved by its own width to be seen whole, which must not pull apart what sits on something from what is under it.
  const settled = placed.map((c) => ({ ...c, x: (c.y && under(asked.get(c.elementId)!, c.y)) || c.x }));
  return { placed: settled, clips, changed: [...changed.values()], under };
}

const DEPTHS = { far: 0.7, behind: 0.25, near: -0.35 };
/** The same for people, a little off from the pieces, so that it is clear who covers what. */
const PEOPLE_AT: Record<(typeof DISTANCES)[number], number> = { near: -0.2, usual: 0, farther: 0.3, far: 0.65 };
const heightOf = (lift: number) => Math.round(clamp(lift, 0, 3) * PERSON);

/** Puts the pieces of a place where the director wants them. Those that were forgotten are spread out behind the people. */
function piecesOf(p: Project, place: ScriptPlace, before: PlaceElement | undefined, reply: StoryboardReply, scenes: number[], isScripted: (id: string) => boolean): Piece[] {
  // One from the library is arranged already.
  if (before?.from) return before.pieces;
  const own = before?.pieces.filter((x) => !isScripted(x.elementId)) ?? [];
  if (place.way !== 'pieces') return own;
  const wanted = scenes.flatMap((n) => reply.scenes[n].pieces);
  return [...own, ...place.pieces.filter((x) => x.name.trim()).map(({ id, name, height }, i): Piece => {
    const old = before?.pieces.find((x) => x.elementId === id);
    const spot = wanted.find((x) => same(x.piece, name));
    if (!spot) return old ?? { id: newId(), elementId: id, x: placeToX(p.shape, PLACES_ACROSS[(i * 2) % 5]), y: 0, scale: 1, flip: false, depth: DEPTHS.behind };
    return {
      id: old?.id ?? newId(), elementId: id, x: placeToX(p.shape, spot.place), y: Math.round(clamp(spot.lift, 0, 3) * PERSON),
      scale: round(clamp(spot.size, 0.05, Math.max(1, TALLEST / height))), flip: old?.flip ?? false, depth: DEPTHS[spot.distance],
    };
  })];
}

/** What a script makes of the cartoon's elements. What was already made for one, such as its picture or voice, stays. */
function elementsFrom(p: Project, script: Script): Element[] {
  const language = p.languages[0];
  const about = (words: string) => (words.trim() ? { about: words } : {});
  const before = <K extends Element['kind']>(id: string, kind: K) => {
    const e = findElement(p, id);
    if (e?.kind !== kind) return {};
    const { about: _, ...rest } = e as ElementOf<K>;
    return rest;
  };
  return [
    ...script.characters.map(({ id, name, about: words, look, wears, sounds }): Character => ({ ...before(id, 'character'), id, kind: 'character', name, look, ...(sounds ? { sounds } : {}), ...about(words), ...(wears ? { wears } : {}) })),
    ...(script.narrator ? [{ ...before(script.narrator.id, 'narrator'), id: script.narrator.id, kind: 'narrator' as const, name: script.narrator.name, scripted: true as const, ...(script.narrator.sounds ? { sounds: script.narrator.sounds } : {}), ...about(script.narrator.about) }] : []),
    ...thingsIn(script).map(({ about: words, ...x }): Element => ({ ratio: 1.2, ...before(x.id, 'thing'), ...x, kind: 'thing', scripted: true, ...about(words) })),
    ...(script.items ?? []).filter((x) => x.kind !== 'thing' && x.name.trim()).map(({ id, kind, name, about: words, why, style = 'title' }): Element => {
      if (kind === 'picture') return { motion: 'zoomIn', ...before(id, 'picture'), id, kind, name, scripted: true, ...about(words), ...(why ? { why } : {}) };
      const old = findElement(p, id);
      const versions = old?.kind === 'text' ? old.versions : {};
      return {
        position: style === 'fact' || style === 'label' ? 'bottom' : 'top', ...before(id, 'text'), id, kind: 'text', name: name.slice(0, 80), style, scripted: true,
        versions: { ...versions, [language]: { ...versions[language], text: name } },
      };
    }),
  ];
}

/** The elements a script will have, before there are scenes to put them in. */
export const elementsOfScript = (p: Project): Element[] => { const script = asDrawn(p); return script ? elementsFrom(p, script) : []; };
/** Scripts wait for their elements until the storyboard. Something decided about one before that needs it now. */
export const keepScripted = (p: Project, id: string): Project => {
  const element = findElement(p, id) ? undefined : elementsOfScript(p).find((e) => e.id === id);
  return element ? { ...p, elements: [...p.elements, element] } : p;
};

const hasArt = (e: Element) => (e.kind === 'thing' && !!(e.assetId || e.drawing)) || (e.kind === 'picture' && !!e.assetId);

function stageScene(
  p: Project, script: Script, written: Script['scenes'][number], reply: StoryboardReply['scenes'][number], first: boolean, place: PlaceElement, made: Element[],
): { scene: Scene; changed: Element[] } {
  const idOf = (name: string | null) => (name === null ? undefined : script.characters.find((c) => same(c.name, name))?.id);
  const itemOf = (name: string) => made.find((e) => (e.kind === 'thing' || e.kind === 'picture' || e.kind === 'text') && (same(e.name, name) || (e.kind === 'text' && same(e.versions[p.languages[0]]?.text ?? '', name))));
  const isCharacter = (id: string) => script.characters.some((c) => c.id === id);
  const before = p.scenes.find((s) => s.id === written.id);
  const lines = spokenLines(written);
  const placeId = place.id;

  const cast: Placed[] = [];
  for (const { character, place: at, facing, distance, lift } of reply.cast) {
    const characterId = idOf(character);
    if (!characterId || cast.some((c) => c.elementId === characterId)) continue;
    const depth = PEOPLE_AT[distance ?? 'usual'];
    cast.push({ elementId: characterId, x: placeToX(p.shape, at), facing, ...(lift ? { y: heightOf(lift) } : {}), ...(depth ? { depth } : {}) });
  }
  // Whoever speaks has to be there, whether or not the director thought of them. A narrator never is.
  for (const { elementId } of lines) {
    if (isCharacter(elementId) && !cast.some((c) => c.elementId === elementId)) cast.push({ elementId, x: placeToX(p.shape, 'center'), facing: hostOf(script)?.id === elementId ? 'viewer' : 'left' });
  }
  const present = (id: string | undefined): id is string => cast.some((c) => c.elementId === id);
  const usesWings = reply.cast.some((c) => isOff(c.place)) || reply.actions.some((a) => a.action === 'walkTo' && isOff(a.to));
  const spread = spreadOut(p.shape, cast);
  const beside = reply.shows.some((s) => s.place !== null && !isOff(s.place) && itemOf(s.item)?.kind === 'thing');
  /** With someone waiting out of view, a shot of everyone would swing over to look for them, and it would not leave room for what stands beside them. */
  const held = usesWings ? MIDDLE : beside ? middleWith(p.shape, spread) : undefined;
  const wide = held === undefined ? {} : { x: held };
  const items = stageItems(p, lines, reply.shows, reply.moves, itemOf, inView(p.shape, spread, wide.x), place);
  const people = spread.map((c) => {
    const at = c.y ? reply.cast.find((x) => idOf(x.character) === c.elementId)?.place : undefined;
    return { ...c, x: (at && items.under(at, c.y!)) ?? c.x };
  });

  const clips: Clip[] = [];
  clips.push({ id: newId(), type: 'camera', shot: 'wide', ...wide, start: { at: 0 }, duration: 1.5, ease: 0 });
  lines.forEach((line, i) => {
    const plan = reply.lines.find((l) => Math.round(l.line) === i + 1);
    const pause = round(clamp(plan?.pause ?? 0.3, 0, 8));
    const old = p.scenes.flatMap((s) => s.clips).find((c): c is ClipOf<'dialogue'> => c.type === 'dialogue' && c.id === line.id);
    const language = p.languages[0];
    clips.push({
      id: line.id, type: 'dialogue', elementId: line.elementId,
      start: i === 0 ? { at: pause } : { at: pause, line: lines[i - 1].id, edge: 'end' },
      versions: { ...old?.versions, [language]: { ...old?.versions[language], text: line.text } },
      ...(plan?.sees.trim() ? { sees: plan.sees.trim().slice(0, 300) } : {}),
    });
    if (!plan) return;
    const duration = round(estimateSpeech(line.text));
    if (plan.expression !== 'neutral' && present(line.elementId)) {
      clips.push({
        id: newId(), type: 'expression', elementId: line.elementId, expression: plan.expression, start: { at: 0, line: line.id }, duration: round(duration + 0.4),
      });
    }
    if (plan.shot) {
      const thing = plan.shotOn === null ? undefined : itemOf(plan.shotOn);
      const shown = thing?.kind === 'thing' && items.placed.some((c) => c.elementId === thing.id) ? thing.id : undefined;
      const target = plan.shot === 'wide' ? undefined : [idOf(plan.shotOn), line.elementId].find(present) ?? shown;
      const seen = plan.shot !== 'wide' && idOf(plan.shotOn) === undefined && shown ? shown : target;
      // With nobody to look at, only a wide shot shows anything.
      clips.push({
        id: newId(), type: 'camera', shot: seen || cast.length > 0 ? plan.shot : 'wide', ...(seen ? { target: seen } : wide), duration, ease: 0,
        // The opening shot is there to show the place, which takes a moment.
        start: { at: i === 0 ? round(clamp(OPENING - pause, 0, duration / 2)) : 0, line: line.id },
      });
    }
  });

  const standing = new Map(people.map((c) => [c.elementId, { x: c.x, y: c.y ?? 0, depth: c.depth ?? 0 }]));
  for (const { character, action, line, delay, seconds, to, facing, distance, lift } of reply.actions) {
    const characterId = idOf(character);
    if (!present(characterId) || (action === 'walkTo' && !to && !distance && lift === null) || (action === 'turn' && !facing)) continue;
    let duration = clamp(seconds, 0.4, 12);
    let wait = delay;
    let goal: { toX?: number; toY?: number; toDepth?: number } = {};
    if (action === 'walkTo') {
      const from = standing.get(characterId)!;
      const y = lift === null ? from.y : heightOf(lift);
      const there = { x: to ? (y ? items.under(to, y) : undefined) ?? placeToX(p.shape, to) : from.x, y, depth: distance ? PEOPLE_AT[distance] : from.depth };
      const away = there.depth === from.depth ? 0 : (there.depth - from.depth) * DEPTH_LENGTH;
      // Stairs take longer.
      duration = Math.max(duration, (Math.hypot(there.x - from.x, away) + Math.abs(there.y - from.y)) / UNITS_PER_SECOND);
      standing.set(characterId, there);
      const said = lines[Math.round(line) - 1];
      // The last one to leave would leave an empty picture behind for the rest of the line.
      if (said && isOff(to) && ![...standing].some(([id, at]) => id !== characterId && Math.abs(at.x - MIDDLE) < OFF_STAGE[p.shape])) wait = Math.max(delay, estimateSpeech(said.text) - duration);
      goal = { ...(to ? { toX: there.x } : {}), ...(there.y === from.y ? {} : { toY: there.y }), ...(away ? { toDepth: there.depth } : {}) };
    }
    clips.push({
      id: newId(), type: 'action', elementId: characterId, action, start: startWith(lines, line, wait), duration: round(duration),
      ...goal, ...(action === 'turn' ? { facing: facing! } : {}),
    });
  }
  for (const { character, expression, line, delay, seconds } of reply.reactions) {
    const characterId = idOf(character);
    if (present(characterId)) {
      clips.push({ id: newId(), type: 'expression', elementId: characterId, expression, start: startWith(lines, line, delay), duration: round(clamp(seconds, 0.4, 12)) });
    }
  }
  clips.push(...items.clips);

  const others = before && addedByHand(p, before, new Set(made.map((e) => e.id)), place);
  const placed = [...people, ...items.placed, ...others?.placed ?? []];
  return {
    changed: items.changed,
    scene: {
      id: written.id, title: written.title, placeId, ...(before?.pieces && before.placeId === placeId ? { pieces: before.pieces } : {}),
      placed, clips: others ? [...clips, ...keptClips(p, before, others.clips, new Set(clips.map((c) => c.id)))] : clips, duration: null, transition: first ? 'cut' : reply.transition,
    },
  };
}

/** Things, pictures and words the user put in a scene. The script does not know them, so directions for it must not lose them. */
function addedByHand(p: Project, scene: Scene, inScript: ReadonlySet<string>, place: PlaceElement): { placed: Placed[]; clips: Clip[] } {
  const isOther = (id: string) => {
    const element = findElement(p, id);
    return !!element && element.kind !== 'character' && !isSpeaker(element) && !element.scripted && !inScript.has(id);
  };
  const isKept = (c: Clip) => {
    if (c.type !== 'move' || c.pieceId === undefined) return 'elementId' in c && isOther(c.elementId);
    const piece = c.elementId === place.id && place.pieces.find((x) => x.id === c.pieceId);
    return !!piece && isOther(piece.elementId);
  };
  return { placed: scene.placed.filter((c) => isOther(c.elementId)), clips: scene.clips.filter(isKept) };
}

/** Clips that stay as they are when the rest of a scene is rewritten. Those tied to a line that is gone keep their time. */
function keptClips(p: Project, before: Scene, clips: Clip[], present: ReadonlySet<string>): Clip[] {
  const placed = layoutScene(before, p.activeLanguage).clips;
  return clips.map((clip) => {
    const was = placed.find((x) => x.clip.id === clip.id)!;
    const gone = (line: string | undefined) => line !== undefined && !present.has(line);
    const c = gone(clip.start.line) ? { ...clip, start: { at: round(was.start) } } : clip;
    return c.type === 'show' && gone(c.until?.line) ? { ...c, until: undefined, duration: round(was.duration) } : c;
  });
}

/** Replaces the cartoon's scenes and characters with the staged script. Voices, pictures and paintings that still fit are kept. */
export function applyStoryboard(p: Project, reply: StoryboardReply): Project {
  const script = asDrawn(p);
  if (!script) return p;
  const made = elementsFrom(p, script);
  const ids = new Set(made.map((e) => e.id));
  const isScripted = (id: string) => ids.has(id) || !!findElement(p, id)?.scripted;
  const known = elementsOf(p, 'place');
  const planOf = (written: Script['scenes'][number]) => script.places?.find((x) => x.id === written.placeId);
  /** Scenes set in the same place share it. Those that say nothing about their place have nothing to share. */
  const keyOf = (written: Script['scenes'][number]) => planOf(written)?.id ?? (written.place.trim() || written.id);
  const places = new Map<string, PlaceElement>();
  const changed: Element[] = [];
  const scenes = script.scenes.flatMap((written, i) => {
    const directions = reply.scenes[i];
    if (!directions) return [];
    const plan = planOf(written);
    const about = written.place.trim();
    const key = keyOf(written);
    let place = places.get(key);
    if (!place) {
      const before = known.find((e) => e.id === plan?.id) ?? (about ? known.find((e) => e.about?.trim() === about) : undefined);
      const readyMade = makePlace(directions.backdrop, (plan?.name || written.title).slice(0, 80) || undefined);
      const reworded = before?.base.kind === 'image' && before.about?.trim() !== about;
      place = {
        ...(!before ? { ...readyMade, id: plan?.id ?? readyMade.id } : before.base.kind === 'builtin' && !before.from ? { ...before, base: readyMade.base } : before),
        // A painting costs money, so whether it still fits is for whoever paid for it to say.
        ...(reworded ? { rough: 'Its description has changed since it was painted.' } : {}),
        about: written.place,
      };
      if (plan) {
        const here = script.scenes.flatMap((s, n) => (reply.scenes[n] && keyOf(s) === key ? [n] : []));
        const { landmark = place.landmark, scale = place.scale, view = place.view, light = place.light } = plan;
        place = { ...place, name: plan.name.slice(0, 80) || place.name, landmark, scale, view, light, pieces: piecesOf(p, plan, before, reply, here, isScripted) };
      }
      places.set(key, place);
    }
    const staged = stageScene(p, script, written, directions, i === 0, place, made);
    changed.push(...staged.changed);
    return [staged.scene];
  });
  if (scenes.length === 0) return p;
  // Backgrounds that no scene uses any more go; ones that were waiting to be used stay.
  const used = new Set(p.scenes.map((s) => s.placeId));
  const staged = [...places.values()];
  const others = p.elements.filter((e) => e.kind !== 'character' && !ids.has(e.id) && !staged.some((x) => x.id === e.id)
    && !(e.kind === 'place' && used.has(e.id)) && !(e.scripted && !hasArt(e)));
  const elements: Element[] = [...made.map((e) => changed.findLast((x) => x.id === e.id) ?? e), ...others, ...staged];
  return { ...setStory(p, { step: 'storyboard' }), elements, scenes };
}

// --- What the scenes leave out -----------------------------------------------

/** Things, pictures and words of the script that no scene shows. */
export const unseenItems = (p: Project): ScriptItem[] =>
  (p.story?.script?.items ?? []).filter((x) => x.name.trim() && !p.scenes.some((s) => s.placed.some((c) => c.elementId === x.id)));

const PLACES_ACROSS = ['far left', 'left', 'center', 'right', 'far right'] as const satisfies readonly Place[];
const placeOfX = (shape: Project['shape'], x: number): Place => {
  if (x < placeToX(shape, 'far left') - 60) return 'off left';
  if (x > placeToX(shape, 'far right') + 60) return 'off right';
  return PLACES_ACROSS.reduce((best, place) => (Math.abs(placeToX(shape, place) - x) < Math.abs(placeToX(shape, best) - x) ? place : best));
};

const linesOf = (p: Project, scene: Scene) => layoutScene(scene, p.languages[0]).clips.flatMap(({ clip }) => (clip.type === 'dialogue' ? [clip] : []));

const describeStaged = (p: Project, scene: Scene) => ({
  title: scene.title,
  place: findElement(p, scene.placeId)?.about ?? '',
  people: scene.placed.flatMap((c) => { const e = findElement(p, c.elementId); return e?.kind === 'character' ? [{ name: e.name, at: placeOfX(p.shape, c.x) }] : []; }),
  showing: scene.placed.flatMap((c) => { const e = findElement(p, c.elementId); return e && e.kind !== 'character' ? [e.name] : []; }),
});
const describeLine = (p: Project, clip: ClipOf<'dialogue'>) => ({ character: findElement(p, clip.elementId)?.name ?? '', text: clip.versions[p.languages[0]]?.text ?? '' });

/** The scenes as they are now, for asking where to put what they leave out. */
export const describeForAdditions = (p: Project, items: ScriptItem[]): StoryInput['additions'] => ({
  shape: p.shape,
  items: items.map((x) => plainItem(x, p.scenes.map((s) => s.id))),
  scenes: p.scenes.map((scene) => ({ ...describeStaged(p, scene), lines: linesOf(p, scene).map((clip) => describeLine(p, clip)) })),
});

/** Adds what was missing to the scenes. Everything already in them stays as it is. */
export const applyAdditions = (p: Project, items: ScriptItem[], reply: AdditionsReply): Project => {
  const wanted = new Set(items.map((x) => x.id));
  return p.story?.script ? addToScenes(p, elementsFrom(p, p.story.script).filter((e) => wanted.has(e.id)), reply) : p;
};

function addToScenes(p: Project, elements: Element[], reply: Pick<AdditionsReply, 'shows' | 'moves'>): Project {
  let made = elements;
  const itemOf = (name: string) => made.find((e) => same(e.name, name) || (e.kind === 'text' && same(e.versions[p.languages[0]]?.text ?? '', name)));
  /** A clip that shows something would hide what is there the whole time before and after it. */
  const always = (scene: Scene, id: string | undefined) => scene.placed.some((c) => c.elementId === id) && !scene.clips.some((c) => c.type === 'show' && c.elementId === id);
  const seen = new Set<string>();
  const scenes = p.scenes.map((scene, i): Scene => {
    const mine = <T extends { scene: number }>(all: T[]) => all.filter((x) => Math.round(x.scene) === i + 1);
    const first = scene.clips.find((c): c is ClipOf<'camera'> => c.type === 'camera' && c.shot === 'wide');
    const people = scene.placed.filter((c) => findElement(p, c.elementId)?.kind === 'character');
    const { placed, clips, changed } = stageItems(p, linesOf(p, scene), mine(reply.shows).filter((x) => !always(scene, itemOf(x.item)?.id)), mine(reply.moves), itemOf, inView(p.shape, people, first?.x), placeIn(p, scene));
    if (placed.length === 0 && clips.length === 0) return scene;
    placed.forEach((c) => seen.add(c.elementId));
    made = made.map((e) => changed.find((x) => x.id === e.id) ?? e);
    return { ...scene, placed: [...scene.placed, ...placed.filter((c) => !scene.placed.some((x) => x.elementId === c.elementId))], clips: [...scene.clips, ...clips] };
  });
  if (scenes.every((s, i) => s === p.scenes[i])) return p;
  const added = made.filter((e) => seen.has(e.id));
  return { ...p, scenes, elements: [...p.elements.map((e) => added.find((x) => x.id === e.id) ?? e), ...added.filter((e) => !findElement(p, e.id))] };
}

// --- Shown, not only told ----------------------------------------------------

/** Movements that go with talking and say nothing by themselves. */
const SMALL = new Set(['nod', 'shakeHead', 'turn']);

/** Lines during which nothing can be seen but someone talking, for people who watch without sound. */
export function bareLines(p: Project): ClipOf<'dialogue'>[] {
  return p.scenes.flatMap((scene, n) => {
    const { clips } = layoutScene(scene, p.activeLanguage);
    const showClips = new Set(clips.flatMap(({ clip }) => (clip.type === 'show' ? [clip.elementId] : [])));
    const lines = clips.filter((c): c is PlacedClip<ClipOf<'dialogue'>> => c.clip.type === 'dialogue');
    return lines.filter(({ clip: line, start, end }, i) => {
      // Somewhere new is something to look at.
      if (i === 0 && p.scenes[n - 1]?.placeId !== scene.placeId) return false;
      const said = (line.versions[p.activeLanguage]?.text ?? '').trim().toLowerCase();
      if (!said || said === NEW_LINE.toLowerCase()) return false;
      const during = clips.filter((c) => c.start < end - 0.2 && c.end > start + 0.2);
      const happens = during.some(({ clip }) => (clip.type === 'action' && !SMALL.has(clip.action)) || clip.type === 'show' || (clip.type === 'move' && clip.pieceId === undefined)
        || (clip.type === 'camera' && findElement(p, clip.target)?.kind === 'thing'));
      if (happens) return false;
      // What stands there all the time shows a line that speaks of it.
      return !scene.placed.some(({ elementId }) => {
        const e = findElement(p, elementId);
        return e && e.kind !== 'character' && !showClips.has(elementId) && (e.kind === 'picture' || (e.name.toLowerCase().match(/[\p{L}\p{M}\d]{4,}/gu) ?? []).some((w) => said.includes(w)));
      });
    }).map((c) => c.clip);
  });
}

export function describeForShowing(p: Project): StoryInput['showing'] {
  const bare = new Set(bareLines(p).map((c) => c.id));
  const ids = p.scenes.map((s) => s.id);
  return {
    shape: p.shape, topic: p.brief,
    items: (p.story?.script?.items ?? []).filter((x) => x.name.trim()).map((x) => plainItem(x, ids)),
    scenes: p.scenes.map((scene) => ({ ...describeStaged(p, scene), lines: linesOf(p, scene).map((clip) => ({ ...describeLine(p, clip), bare: bare.has(clip.id) })) })),
  };
}

/** Adds what shows the bare lines. New things become part of the script, so that they are made with the rest. */
export function applyShowing(p: Project, reply: ShowingReply): Project {
  const script = p.story?.script;
  if (!script) return p;
  const before = script.items ?? [];
  const lines = p.scenes.map((s) => linesOf(p, s));
  const shown = reply.shows.flatMap((x) => (p.scenes[Math.round(x.scene) - 1] ? [x.item] : []));
  const fresh = itemsFrom(reply.items.filter((x) => shown.some((n) => same(n, x.name))), before, [], p.scenes.map((s) => s.id), () => undefined).filter((x) => !before.some((b) => b.id === x.id));
  const withItems = setScript(p, (s) => ({ ...s, items: [...before, ...fresh] }));
  const isItem = new Set([...before, ...fresh].map((x) => x.id));
  // What there is already may have been changed by hand since the script.
  const made = elementsFrom(withItems, withItems.story!.script!).filter((e) => isItem.has(e.id)).map((e) => findElement(p, e.id) ?? e);
  const next = addToScenes(withItems, made, reply);
  return {
    ...next,
    scenes: next.scenes.map((scene, i): Scene => {
      const actions = reply.actions.flatMap(({ scene: n, character, action, line, delay, seconds }): Clip[] => {
        const who = scene.placed.find((c) => { const e = findElement(p, c.elementId); return e?.kind === 'character' && same(e.name, character); });
        return Math.round(n) === i + 1 && who ? [{ id: newId(), type: 'action', elementId: who.elementId, action, start: startWith(lines[i], line, delay), duration: round(clamp(seconds, 0.4, 12)) }] : [];
      });
      const saw = new Map(reply.lines.flatMap((x) => (Math.round(x.scene) === i + 1 && x.sees.trim() ? [[lines[i][Math.round(x.line) - 1]?.id, x.sees.trim().slice(0, 300)]] : [])));
      return { ...scene, clips: [...scene.clips.map((c) => (c.type === 'dialogue' && saw.has(c.id) ? { ...c, sees: saw.get(c.id) } : c)), ...actions] };
    }),
  };
}

// --- One scene ---------------------------------------------------------------

/** Whether something is only seen as part of a scene's background. */
export const isPieceOnly = (p: Project, scene: Scene, id: string): boolean =>
  !scene.placed.some((c) => c.elementId === id) && !!placeIn(p, scene)?.pieces.some((x) => x.elementId === id);

/** A name for everything a scene can hold, by which AI knows it. No two are the same. */
export function labelsOf(p: Project): Map<string, string> {
  const labels = new Map<string, string>();
  const taken = new Set<string>();
  for (const e of p.elements) {
    if (e.kind === 'place') continue;
    const words = e.kind === 'text' ? e.versions[p.activeLanguage]?.text || e.name : e.name;
    const name = words.trim().slice(0, 120) || KINDS[e.kind].label;
    let label = name;
    for (let n = 2; taken.has(label.toLowerCase()); n += 1) label = `${name} (${n})`;
    taken.add(label.toLowerCase());
    labels.set(e.id, label);
  }
  return labels;
}

/** A scene as AI reads and rewrites it. Only sounds are left out; `applyScene` keeps them. */
export function describeScene(p: Project, scene: Scene): SceneReply {
  const labels = labelsOf(p);
  const name = (id: string | undefined) => labels.get(id ?? '') ?? null;
  const blank = {
    character: null, text: null, action: null, toX: null, toY: null, toDepth: null, toSize: null, enter: null, exit: null, until: null, facing: null, expression: null, shot: null, ease: null,
  };
  const pieces = placeIn(p, scene)?.pieces ?? [];
  const isPerson = (id: string) => findElement(p, id)?.kind === 'character';
  return {
    title: scene.title || 'Scene',
    transition: scene.transition,
    cast: scene.placed.flatMap((c) => {
      const character = name(c.elementId);
      return character === null || !isPerson(c.elementId) ? [] : [{ character, x: c.x, facing: c.facing, y: c.y ?? 0, depth: c.depth ?? 0 }];
    }),
    items: scene.placed.flatMap((c) => {
      const item = name(c.elementId);
      const front = findElement(p, c.elementId)?.kind === 'picture' ? c.layer !== 'behind' : c.layer === 'front';
      return item === null || isPerson(c.elementId) ? [] : [{ item, x: c.x, y: c.y ?? 0, size: c.scale ?? 1, facing: c.facing === 'left' ? 'left' : 'right', front }];
    }),
    clips: scene.clips.flatMap((clip): SceneReply['clips'] => {
      if (clip.type === 'sound') return [];
      const { at, line, edge } = clip.start;
      const base = { ...blank, id: clip.id, at, anchor: line ?? null, edge: line === undefined ? null : edge ?? 'start' as const };
      if (clip.type === 'camera') return [{ ...base, type: clip.type, character: name(clip.target), duration: clip.duration, shot: clip.shot, ease: clip.ease }];
      const about = { ...base, character: name(clip.type === 'move' && clip.pieceId !== undefined ? pieces.find((x) => x.id === clip.pieceId)?.elementId : clip.elementId) };
      switch (clip.type) {
        case 'dialogue': return [{ ...about, type: clip.type, duration: null, text: clip.versions[p.activeLanguage]?.text ?? '' }];
        case 'action': return [{ ...about, type: clip.type, duration: clip.duration, action: clip.action, toX: clip.toX ?? null, toY: clip.toY ?? null, toDepth: clip.toDepth ?? null, facing: clip.facing ?? null }];
        case 'expression': return [{ ...about, type: clip.type, duration: clip.duration, expression: clip.expression }];
        case 'show': return [{ ...about, type: clip.type, duration: clip.duration, enter: clip.enter, exit: clip.exit, until: clip.until ? clip.until.line ?? 'end' : null }];
        default: return [{ ...about, type: clip.type, duration: clip.duration, toX: clip.toX ?? null, toY: clip.toY ?? null, toSize: clip.toScale ?? null }];
      }
    }),
  };
}

export function applyScene(p: Project, sceneId: string, reply: SceneReply): Project {
  const scene = p.scenes.find((s) => s.id === sceneId);
  if (!scene) return p;
  const labels = [...labelsOf(p)];
  const elementOf = (name: string | null) => (name === null ? undefined : findElement(p, labels.find(([, label]) => same(label, name))?.[0]));
  const isPerson = (id: string) => findElement(p, id)?.kind === 'character';
  const isLine = (id: string | null | undefined) => reply.clips.some((c) => c.type === 'dialogue' && c.id === id);
  const old = new Map(scene.clips.map((c) => [c.id, c]));
  /** The ids AI made up become ids of our own. */
  const ids = new Map<string, string>();
  for (const { id, type } of reply.clips) if (!ids.has(id)) ids.set(id, old.get(id)?.type === type ? id : newId());
  const used = new Set<string>();
  const x = (v: number) => Math.round(clamp(v, -600, 2600));
  const height = (v: number) => Math.round(clamp(v, -1500, 3000));
  const pieces = placeIn(p, scene)?.pieces ?? [];

  const make = (clip: SceneReply['clips'][number], base: { id: string; start: Clip['start'] }, before: Clip | undefined): Clip | null => {
    const element = elementOf(clip.character);
    const duration = round(clamp(clip.duration ?? (before && 'duration' in before ? before.duration : 2), 0.1, 600));
    if (clip.type === 'camera') {
      if (!clip.shot) return null;
      const target = element?.kind === 'character' || element?.kind === 'thing' ? element.id : undefined;
      const still = before?.type === 'camera' && !before.target && !target ? before.x : undefined;
      return { ...base, type: 'camera', shot: clip.shot, duration, ease: round(clamp(clip.ease ?? 0, 0, duration)), ...(target ? { target } : {}), ...(still === undefined ? {} : { x: still }) };
    }
    if (!element) return null;
    const elementId = element.id;
    const { can } = KINDS[element.kind];
    if (clip.type === 'dialogue') {
      if (!can.speak || !clip.text?.trim()) return null;
      const versions = before?.type === 'dialogue' ? before.versions : {};
      // Another speaker needs another recording.
      const kept = before?.type === 'dialogue' && before.elementId !== elementId
        ? Object.fromEntries(Object.entries(versions).map(([l, { take: _, ...v }]) => [l, v])) : versions;
      return { ...base, type: 'dialogue', elementId, ...(before?.type === 'dialogue' && before.sees ? { sees: before.sees } : {}), versions: { ...kept, [p.activeLanguage]: { ...kept[p.activeLanguage], text: clip.text.slice(0, 2000) } } };
    }
    if (clip.type === 'action') {
      if (!can.act || !clip.action || (clip.action === 'walkTo' && clip.toX === null && clip.toY === null && clip.toDepth === null)) return null;
      return {
        ...base, type: 'action', elementId, action: clip.action, duration,
        ...(clip.action !== 'walkTo' ? {} : {
          ...(clip.toX === null ? {} : { toX: x(clip.toX) }), ...(clip.toY === null ? {} : { toY: height(clip.toY) }), ...(clip.toDepth === null ? {} : { toDepth: clampDepth(clip.toDepth) }),
        }), ...(clip.action === 'turn' ? { facing: clip.facing ?? 'left' } : {}),
      };
    }
    if (clip.type === 'expression') return can.feel && clip.expression ? { ...base, type: 'expression', elementId, expression: clip.expression, duration } : null;
    if (clip.type === 'show') {
      const until = clip.until === 'end' ? { until: {} } : isLine(clip.until) ? { until: { line: ids.get(clip.until!)! } } : {};
      return can.show ? { ...base, type: 'show', elementId, enter: clip.enter ?? 'none', exit: clip.exit ?? 'none', duration, ...until } : null;
    }
    const to = {
      ...(typeof clip.toX === 'number' ? { toX: x(clip.toX) } : {}), ...(typeof clip.toY === 'number' ? { toY: height(clip.toY) } : {}),
      ...(typeof clip.toSize === 'number' ? { toScale: round(clamp(clip.toSize, 0.05, 20)) } : {}),
    };
    if (!can.move || Object.keys(to).length === 0) return null;
    // A thing of the background moves there, unless it is meant to be in the scene as well.
    const own = before?.type === 'move' && pieces.some((e) => e.id === before.pieceId && e.elementId === elementId) ? before.pieceId : undefined;
    const pieceId = own ?? (reply.items.some((e) => elementOf(e.item)?.id === elementId) ? undefined : pieces.find((e) => e.elementId === elementId)?.id);
    return { ...base, type: 'move', elementId: pieceId === undefined ? elementId : scene.placeId, ...(pieceId === undefined ? {} : { pieceId }), duration, ...to };
  };

  const was = layoutScene(scene, p.activeLanguage).clips;
  let clips = reply.clips.flatMap((clip): Clip[] => {
    const id = ids.get(clip.id)!;
    if (used.has(id)) return [];
    const start: Clip['start'] = { at: round(clamp(clip.at, -600, 600)) };
    const line = clip.anchor === null ? undefined : ids.get(clip.anchor);
    if (line !== undefined && line !== id && isLine(clip.anchor)) {
      start.line = line;
      if (clip.edge === 'end') start.edge = 'end';
    } else if (clip.anchor !== null && old.get(id)?.start.line === clip.anchor) {
      // Its line is gone, so it keeps the time it had.
      start.at = round(was.find((c) => c.clip.id === id)!.start);
    } else start.at = Math.max(0, start.at);
    const made = make(clip, { id, start }, old.get(id));
    if (!made) return [];
    used.add(id);
    return [made];
  });

  const placed: Placed[] = [];
  const isNew = (e: Element | undefined): e is Element => !!e && KINDS[e.kind].staged && !placed.some((c) => c.elementId === e.id);
  for (const { character, x: at, facing, y, depth } of reply.cast) {
    const element = elementOf(character);
    if (isNew(element) && element.kind === 'character') placed.push({ elementId: element.id, x: x(at), facing, ...(y ? { y: height(y) } : {}), ...(depth ? { depth: clampDepth(depth) } : {}) });
  }
  for (const { item, x: at, y, size, facing, front } of reply.items ?? []) {
    const element = elementOf(item);
    if (!isNew(element) || element.kind === 'character') continue;
    const before = scene.placed.find((c) => c.elementId === element.id);
    // Where words go has nothing to do with these numbers, so there is nothing to change either.
    if (element.kind === 'text') placed.push(before ?? { elementId: element.id, x: MIDDLE, facing: 'right' });
    else if (element.kind === 'picture') placed.push({ ...(before ?? { elementId: element.id, x: MIDDLE, facing }), layer: front ? undefined : 'behind' });
    else {
      placed.push({
        ...before, elementId: element.id, x: x(at), facing, layer: front ? 'front' : before?.layer === 'behind' ? 'behind' : undefined,
        y: y || before?.y !== undefined ? Math.round(clamp(y, -1500, 3000)) : undefined, scale: size !== 1 || before?.scale !== undefined ? round(clamp(size, 0.05, 20)) : undefined,
      });
    }
  }
  for (const clip of clips) {
    if (!('elementId' in clip) || !isNew(findElement(p, clip.elementId))) continue;
    placed.push(scene.placed.find((c) => c.elementId === clip.elementId) ?? { elementId: clip.elementId, x: MIDDLE, facing: isPerson(clip.elementId) ? 'left' : 'right' });
  }
  clips = clips.map((c) => (c.type === 'camera' && c.target && !placed.some((e) => e.elementId === c.target) ? { ...c, target: undefined } : c));

  const kept = keptClips(p, scene, scene.clips.filter((c) => c.type === 'sound'), used);
  const next: Scene = { ...scene, title: reply.title.slice(0, 200), transition: reply.transition, placed, clips: [...clips, ...kept] };
  // Lines that wait for each other in a circle go by plain scene time instead.
  for (const clip of next.clips) {
    if (clip.start.line !== undefined && !canFollow(next, clip.id, clip.start.line)) {
      next.clips = next.clips.map((c) => (c === clip ? { ...c, start: { at: Math.max(0, c.start.at) } } : c));
    }
  }
  if (next.duration !== null) {
    // A fixed length should not cut off what was just added.
    const end = Math.max(...layoutScene({ ...next, duration: null }, p.activeLanguage).clips.map((c) => c.start + clipDuration(c.clip, p.activeLanguage)), 0);
    if (end > next.duration) next.duration = round(Math.min(600, end + 0.4));
  }
  return { ...p, scenes: p.scenes.map((s) => (s.id === sceneId ? next : s)) };
}
