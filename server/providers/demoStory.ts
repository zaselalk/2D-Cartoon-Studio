/** The demo's side of making a story: two sample scripts, and simple rules in place of a director. */
import { type Drawing, type DrawingReply, newDrawing, type RedrawingReply } from '../../src/document/drawing.ts';
import { followsLook, type PartReply, type RepartReply } from '../../src/document/parts.ts';
import type {
  AdditionsReply, DrawingsReply, FactsReply, Findings, GuideReply, ItemsReply, Move, SceneReply, ScriptReply, Show, ShowingReply, StoryboardReply, StoryInput, StoryTask, TranslationReply,
} from '../../src/ai/replies.ts';

const ROBOT: ScriptReply = {
  title: 'The Honest Robot',
  telling: 'acted',
  narrator: null,
  characters: [
    {
      name: 'Pip', about: 'A ten-year-old inventor who talks fast and never doubts herself', sounds: { gender: 'female', tone: 'young, excited' }, age: 'child', build: 'slim',
      skin: '#c98a5e', hair: '#2a1a16', hairStyle: 'bun', top: '#f2b632', bottom: '#2f4a7a', shoes: '#8c3b2e', glasses: true, beard: false, clothes: null, hat: null,
    },
    {
      name: 'Grandpa Joe', about: 'Her calm grandfather, who has seen many inventions fail', sounds: { gender: 'male', tone: 'calm, old' }, age: 'adult', build: 'stocky',
      skin: '#f2c9a0', hair: '#d9d9de', hairStyle: 'short', top: '#4f8a6b', bottom: '#5a4632', shoes: '#3a2b2b', glasses: false, beard: true, clothes: null, hat: null,
    },
  ],
  guide: {
    setting: 'A small village in our own time, with tidy little houses and gardens', look: 'Round, friendly shapes and a little too many gadgets',
    colors: [{ name: 'door red', hex: '#d64545' }, { name: 'garden green', hex: '#6fae5a' }, { name: 'wall cream', hex: '#f4e8d0' }, { name: 'brass', hex: '#d9a441' }, { name: 'sky blue', hex: '#bfe3f2' }],
    light: 'Soft morning sun', avoid: 'Big city buildings, dark corners',
  },
  items: [],
  asked: [],
  places: [
    {
      name: 'Village street', description: 'A quiet village street in the morning, small houses with coloured doors, trees and a low garden wall', build: 'one picture', why: 'Nothing in it has to move',
      landmark: 'a small house with a bright red door', scale: 'The houses are twice as tall as a person', view: 'level', light: 'Morning sun',
      pieces: [
        { name: 'House', description: 'A small village house with a coloured door', height: 2.2, view: 'front' }, { name: 'Street tree', description: 'A round green tree with a brown trunk', height: 1.8, view: 'side' },
      ],
    },
    {
      name: 'Living room', description: 'A cosy living room with a big window, a round rug, shelves full of odd inventions and warm light', build: 'one picture', why: 'Nothing in it has to move',
      landmark: 'a tall shelf full of odd inventions', scale: 'A small room, a little higher than a person can reach', view: 'inside', light: 'Warm lamps',
      pieces: [{ name: 'Shelf', description: 'A wooden shelf full of odd inventions', height: 1.3, view: 'front' }, { name: 'Armchair', description: 'A soft green armchair', height: 0.6, view: 'corner' }],
    },
  ],
  scenes: [
    {
      title: 'Big news', place: 'Village street',
      lines: [
        { character: 'Pip', text: 'Grandpa! I built a robot that can only tell the truth!', facts: [] },
        { character: 'Grandpa Joe', text: 'Oh dear. Did it say anything about my singing?', facts: [] },
        { character: 'Pip', text: 'It asked me to hide your guitar.', facts: [] },
      ],
    },
    {
      title: 'The question', place: 'Living room',
      lines: [
        { character: 'Grandpa Joe', text: 'So where is this honest robot of yours?', facts: [] },
        { character: 'Pip', text: 'It left. I asked if I was the best inventor in the world.', facts: [] },
        { character: 'Grandpa Joe', text: 'And what did it say?', facts: [] },
        { character: 'Pip', text: 'It said the best one built the inventor. That is you, Grandpa.', facts: [] },
      ],
    },
  ],
};

/** A sample about something real. Its facts are found again by the words after each line. */
const SIGIRIYA = {
  title: 'The King on the Rock',
  telling: 'mixed',
  narrator: { name: 'Narrator', about: 'Calm and warm, like someone telling a secret by a fire', sounds: { gender: 'any', tone: 'calm, warm' } },
  characters: [
    {
      name: 'King Kashyapa', about: 'A proud king who never stops looking over his shoulder', sounds: { gender: 'male', tone: 'proud, deep' }, age: 'adult', build: 'average',
      skin: '#a86b42', hair: '#1f1a1a', hairStyle: 'long', top: '#b23434', bottom: '#e0b040', shoes: '#6b4a2e', glasses: false, beard: true, clothes: 'A long red royal coat with gold buttons', hat: 'A golden crown with red stones',
    },
  ],
  guide: {
    setting: 'Sri Lanka in the 5th century: red brick, carved stone, tiled roofs, cotton robes and gold', look: 'Curved outlines, lotus and lion patterns, worn stone',
    colors: [{ name: 'rock orange', hex: '#c48a5c' }, { name: 'jungle green', hex: '#4e9654' }, { name: 'brick red', hex: '#b23434' }, { name: 'gold', hex: '#e8b23c' }, { name: 'cream', hex: '#f6e7c8' }],
    light: 'Warm evening sun from the left', avoid: 'Modern buildings, snow, castles with pointed towers, writing',
  },
  items: [
    { kind: 'thing', name: 'Throne', description: 'An ornate golden throne with red cushions and carved lions', height: 0.85, style: null, scenes: [2], facts: [], view: 'corner', why: 'It is what the king stole and is afraid to lose' },
    { kind: 'picture', name: 'Lion Gate', description: 'A gate in a huge rock: the head and paws of a giant lion built of brick, with stairs going up between the paws', height: null, style: null, scenes: [3], facts: /paws/, view: null, why: 'Everyone who visited had to walk through it' },
    { kind: 'picture', name: 'Frescoes', description: 'Old paintings of ladies with flowers and golden jewellery on a curved orange rock wall', height: null, style: null, scenes: [3], facts: /Paintings/, view: null, why: 'They are still there after 1,500 years' },
    { kind: 'text', name: '477 CE', description: '', height: null, style: 'date', scenes: [1], facts: /477/, view: null, why: '' },
    { kind: 'text', name: '495 CE', description: '', height: null, style: 'date', scenes: [3], facts: /with an army/, view: null, why: '' },
  ],
  places: [
    {
      name: 'Sigiriya', description: 'A huge orange rock rising out of a wide green jungle under a warm evening sky, with a sandy path in front', build: 'pieces', why: 'People walk behind the trees, and clouds pass the rock',
      landmark: 'Sigiriya rock', scale: 'The rock is as high as a hundred people, and the trees at its foot look tiny', view: 'far', light: 'Warm evening sun',
      pieces: [
        { name: 'Cloud', description: 'A long, flat evening cloud', height: 0.5, view: 'side' },
        { name: 'Palm tree', description: 'A green jungle tree with a thin brown trunk', height: 1.5, view: 'side' },
      ],
    },
    {
      name: 'Palace terrace', description: 'A stone palace terrace high above the jungle, with low walls, red banners and a golden evening sky', build: 'one picture', why: 'Nothing in it has to move',
      landmark: 'a low wall with carved lions, and the jungle far below', scale: 'The terrace is high up: the jungle below looks like moss', view: 'high', light: 'Golden light just before sunset',
      pieces: [{ name: 'Red banner', description: 'A tall red banner on a pole', height: 1.6, view: 'side' }, { name: 'Stone pillar', description: 'A carved stone pillar', height: 1.8, view: 'front' }],
    },
  ],
  scenes: [
    {
      title: 'The rock', place: 'Sigiriya',
      lines: [
        { character: 'Narrator', text: 'This rock rises 180 metres above the jungle. A king lived on top of it.', facts: /180 metres/ },
        { character: 'Narrator', text: 'In 477, Kashyapa took the throne from his own father.', facts: /477/ },
      ],
    },
    {
      title: 'The worried king', place: 'Palace terrace',
      lines: [
        { character: 'King Kashyapa', text: 'My brother fled to India. One day he will be back!', facts: /fled/ },
        { character: 'Narrator', text: 'So the king built his palace where no army could climb.', facts: /on top of the rock/ },
        { character: 'King Kashyapa', text: 'Let him try. He hates stairs.', facts: null },
      ],
    },
    {
      title: 'The way up', place: 'Sigiriya',
      lines: [
        { character: 'Narrator', text: 'Visitors walked in between the paws of a giant lion.', facts: /paws/ },
        { character: 'Narrator', text: 'Painted ladies still look down after 1,500 years.', facts: /Paintings/ },
        { character: 'Narrator', text: 'In 495 his brother came back with an army. The king lost everything. The rock is still there.', facts: /with an army/ },
      ],
    },
  ],
} as const;

/** What the demo finds on the web, whatever it is asked. */
export const FOUND: Findings = {
  text: [
    'Sigiriya is a rock in the middle of Sri Lanka that rises about 180 metres above the land around it. [1]',
    'King Kashyapa took the throne from his father, Dhatusena, in 477 CE. [2]',
    'His brother Moggallana, the rightful heir, fled to India. [2]',
    'Kashyapa built his palace on top of the rock. [1]',
    'Visitors entered between the paws of a huge lion built of brick, and only the paws are left today. [1]',
    'Paintings of women from about 1,500 years ago survive in a sheltered part of the rock. [3]',
    'Moggallana came back with an army in 495 CE and defeated Kashyapa. [2]',
    'Sigiriya has been a UNESCO World Heritage Site since 1982. [3]',
  ].join('\n'),
  sources: [
    { url: 'https://example.com/demo/sigiriya-rock', title: 'Demo source: the rock' },
    { url: 'https://example.com/demo/kashyapa', title: 'Demo source: the kings' },
    { url: 'https://example.com/demo/world-heritage', title: 'Demo source: world heritage' },
  ],
};

function facts({ notes, findings }: StoryInput['facts']): FactsReply {
  const sentences = notes.split(/\n+|(?<=[.!?])\s+(?=\p{Lu})/u).map((s) => s.replace(/^[-*•\s]+/, '').trim()).filter(Boolean);
  const found = [...findings.matchAll(/^(.+?) \[(\d+)\]$/gm)];
  return { facts: [
    ...sentences.slice(0, 30).map((text) => ({ text: text.slice(0, 500), from: 'notes' as const, source: null })),
    ...found.map(([, text, n]) => ({ text, from: 'web' as const, source: Number(n) })),
  ] };
}

/** What follows "show" in the idea. Whatever is not in the sample is left out of it. */
function askedIn(topic: string, there: readonly { name: string }[]): ScriptReply['asked'] {
  const [, list = ''] = /\bshow (?:us )?([^.!?\n]+)/i.exec(topic) ?? [];
  const plain = (words: string) => words.toLowerCase().replace(/^(the|a|an) /, '').replace(/e?s$/, '');
  return list.split(/,| and /).map((x) => x.trim()).filter(Boolean).slice(0, 8).map((what) => ({ what, shownBy: there.find((x) => plain(x.name) === plain(what))?.name ?? null }));
}

/** Facts come numbered, and not at all for a made-up story. */
function script(input: { topic: string; facts?: { text: string }[]; guide?: GuideReply['guide']; library?: { kind: string; name: string; description: string; otherStyle?: true }[] }): ScriptReply {
  const reply = scriptFor(input);
  return input.library ? { ...reply, library: picksFrom(reply, input.library) } : reply;
}
/** The demo takes what shares a word with something in the story. */
function picksFrom(reply: ScriptReply, library: { kind: string; name: string; otherStyle?: true }[]): NonNullable<ScriptReply['library']> {
  const words = (name: string) => name.toLowerCase().split(/[^\p{L}\d]+/u).filter((w) => w.length > 2);
  const wanted = [
    ...reply.characters.map((x) => ({ ...x, kind: 'character', about: x.clothes })), ...reply.items.map((x) => ({ ...x, about: x.description })),
    ...reply.places.flatMap((x) => [{ ...x, kind: 'place', about: x.description }, ...x.pieces.map((y) => ({ ...y, kind: 'thing', about: y.description }))]),
  ];
  const used = new Set<number>();
  return wanted.flatMap(({ kind, name, about }) => {
    const at = library.findIndex((x, i) => !used.has(i) && !x.otherStyle && x.kind === kind && words(x.name).some((w) => words(name).includes(w)));
    if (at < 0) return [];
    used.add(at);
    const same = library[at].name.toLowerCase() === name.toLowerCase();
    return [{ name, item: at + 1, way: same ? 'use' as const : 'extend' as const, why: same ? 'It is what the story talks about' : 'It is nearly what the story talks about', change: same ? null : about }];
  });
}
function scriptFor({ topic, facts, guide: before }: { topic: string; facts?: { text: string }[]; guide?: GuideReply['guide'] }): ScriptReply {
  const given = (facts ?? []).map((f) => f.text);
  if (!/sigiri/i.test([topic, ...given].join(' '))) return { ...ROBOT, guide: before ?? ROBOT.guide, asked: askedIn(topic, [...ROBOT.characters, ...ROBOT.places]) };
  const numbers = (words: RegExp | readonly number[] | null) => (words instanceof RegExp ? given.flatMap((f, i) => (words.test(f) ? [i + 1] : [])).slice(0, 1) : []);
  return structuredClone({
    ...SIGIRIYA,
    guide: before ?? { ...SIGIRIYA.guide, colors: [...SIGIRIYA.guide.colors] },
    asked: askedIn(topic, [...SIGIRIYA.items, ...SIGIRIYA.places]),
    items: SIGIRIYA.items.map((x) => ({ ...x, scenes: [...x.scenes], facts: numbers(x.facts) })),
    places: SIGIRIYA.places.map((x) => ({ ...x, pieces: [...x.pieces] })),
    characters: [...SIGIRIYA.characters],
    scenes: SIGIRIYA.scenes.map((s) => ({ ...s, lines: s.lines.map((l) => ({ ...l, facts: numbers(l.facts) })) })),
  });
}

/** Things the demo recognises in a script. */
const KNOWN: [RegExp, string, string, number][] = [
  [/\blambor?ghinis?\b/i, 'Lamborghini', 'A low yellow sports car', 0.65], [/\bcars?\b/i, 'Car', 'A shiny red car', 0.7], [/\bthrone\b/i, 'Throne', 'An ornate golden throne with red cushions', 0.85],
  [/\btrees?\b/i, 'Tree', 'A round green tree with a brown trunk', 1.8], [/\bvase\b/i, 'Vase', 'A blue vase with a golden foot', 0.3], [/\bguitar\b/i, 'Guitar', 'An old wooden guitar', 0.5],
];
function items({ scenes }: StoryInput['items']): ItemsReply {
  const found = KNOWN.flatMap(([word, name, description, height]) => {
    const here = scenes.flatMap((s, i) => (s.lines.some((l) => word.test(l.text)) ? [i + 1] : []));
    return here.length ? [{ kind: 'thing' as const, name, description, height, style: null, scenes: here, facts: [], view: 'side' as const, why: 'Someone talks about it' }] : [];
  });
  return { items: found.filter((x) => x.name !== 'Car' || !found.some((y) => y.name === 'Lamborghini')) };
}

/** Colours and light that fit any cartoon, and a plain reading of what each place is. */
const guide = ({ topic, characters, places, items: things }: StoryInput['guide']): GuideReply => {
  const old = /sigiri|king|ancient|century/i.test(`${topic} ${places.map((x) => x.description).join(' ')}`);
  return {
    guide: old ? { ...SIGIRIYA.guide, colors: [...SIGIRIYA.guide.colors] } : ROBOT.guide,
    places: places.map(({ name, description }) => ({
      name, landmark: null, scale: null, light: '',
      view: /\b(room|kitchen|cafeteria|hall|office|inside|indoor)/i.test(`${name} ${description}`) ? 'inside' : /\b(summit|terrace|rooftop)/i.test(`${name} ${description}`) ? 'high' : 'level',
    })),
    items: things.map(({ name }) => ({ name, view: 'side', why: 'It is part of the story' })),
    asked: askedIn(topic, [...characters, ...places, ...things]),
  };
};

type Item = StoryInput['storyboard']['items'][number];
/** The line that speaks of an item, by any longer word they share. */
const lineOf = (item: Item, lines: { text: string }[]) => {
  const words = item.name.toLowerCase().match(/[\p{L}\d]{3,}/gu) ?? [];
  return lines.findIndex((l) => words.some((w) => l.text.toLowerCase().includes(w.replace(/s$/, ''))));
};
const DRIVES = /\b(car|lamborghini|truck|van|bus|boat|train)\b/i;

function shows(wanted: Item[], lines: { text: string }[]): { shows: Show[]; moves: Move[] } {
  const blank = { delay: 0, place: null, facing: null, lift: null, size: null, front: null, motion: null, position: null };
  const pictures = wanted.filter((x) => x.kind === 'picture');
  return {
    shows: wanted.map((item, i): Show => {
      const said = lineOf(item, lines);
      if (item.kind === 'thing') {
        const drives = DRIVES.test(item.name);
        return { ...blank, item: item.name, line: drives ? Math.max(1, said + 1) : 0, until: null, enter: 'none', exit: 'none', place: drives ? 'off left' : i % 2 ? 'far left' : 'far right', facing: 'right', lift: 0, size: 1, front: false };
      }
      const line = said >= 0 ? said + 1 : item.kind === 'text' ? lines.length : Math.min(lines.length, pictures.indexOf(item) + 1);
      return {
        ...blank, item: item.name, line, until: line < lines.length ? line + 1 : null, enter: item.kind === 'text' ? 'pop' : 'fade', exit: 'fade',
        front: item.kind === 'picture' ? true : null, motion: item.kind === 'picture' ? (pictures.indexOf(item) % 2 ? 'panLeft' : 'zoomIn') : null, position: item.kind === 'text' ? 'top' : null,
      };
    }),
    moves: wanted.filter((x) => x.kind === 'thing' && DRIVES.test(x.name)).map((x): Move => ({ item: x.name, line: Math.max(1, lineOf(x, lines) + 1), delay: 0, seconds: 1.6, to: 'center', lift: null, size: null })),
  };
}

const additions = ({ items: wanted, scenes }: StoryInput['additions']): AdditionsReply => {
  const at = (item: Item) => item.scenes[0] ?? Math.max(0, scenes.findIndex((s) => lineOf(item, s.lines) >= 0)) + 1;
  const all = scenes.map((s, i) => ({ scene: i + 1, ...shows(wanted.filter((x) => at(x) === i + 1), s.lines) }));
  return { shows: all.flatMap((s) => s.shows.map((x) => ({ ...x, scene: s.scene }))), moves: all.flatMap((s) => s.moves.map((x) => ({ ...x, scene: s.scene }))) };
};

/** Someone moves where there is anyone to see, and elsewhere the most telling word is written. */
const showing = ({ scenes }: StoryInput['showing']): ShowingReply => {
  const bare = scenes.flatMap((s, n) => s.lines.flatMap((l, i) => (l.bare ? [{ ...l, scene: n + 1, line: i + 1, people: s.people, last: i === s.lines.length - 1 }] : [])));
  const written = bare.filter((l) => !l.people.some((c) => c.name === l.character));
  const wordOf = (text: string) => (/\d[\d,.]*\s\p{L}+/u.exec(text)?.[0] ?? [...text.match(/[\p{L}\p{M}]+/gu) ?? ['…']].sort((a, b) => b.length - a.length)[0]).toUpperCase();
  return {
    items: written.map((l) => ({ kind: 'text', name: wordOf(l.text), description: '', height: null, style: 'date', scenes: [l.scene], facts: [], view: null, why: '' })),
    lines: bare.map((l) => ({ scene: l.scene, line: l.line, sees: written.includes(l) ? `The words ${wordOf(l.text)}` : `${l.character} points it out` })),
    shows: written.map((l) => ({
      scene: l.scene, item: wordOf(l.text), line: l.line, delay: 0.2, until: l.last ? null : l.line + 1, enter: 'pop', exit: 'fade', place: null, facing: null, lift: null, size: null, front: null, motion: null, position: 'top',
    })),
    moves: [],
    actions: bare.filter((l) => !written.includes(l)).map((l) => ({ scene: l.scene, line: l.line, character: l.character, action: 'point', delay: 0.2, seconds: 1.6 })),
  };
};

type Expression = StoryboardReply['scenes'][number]['lines'][number]['expression'];
const mood = (text: string): Expression => (/!/.test(text) ? 'happy' : /\?/.test(text) ? 'surprised' : 'neutral');

function storyboard(input: StoryInput['storyboard']): StoryboardReply {
  const isPerson = (name: string) => input.characters.some((c) => c.name === name);
  const backdrops = ['street', 'room', 'night'] as const;
  return {
    scenes: input.scenes.map((scene, s) => {
      const spoken = [...new Set(scene.lines.map((l) => l.character))];
      const people = (spoken.length ? spoken.filter(isPerson) : input.characters.map((c) => c.name)).slice(0, 3);
      const place = input.places.find((x) => x.name === scene.place);
      const first = input.scenes.findIndex((x) => x.place === scene.place) === s;
      const places = people.length === 1 ? ['center'] as const : people.length === 2 ? ['left', 'right'] as const : ['far left', 'center', 'far right'] as const;
      const walksIn = s === 0 && people.length > 1;
      const staged = shows(input.items.filter((x) => x.scenes.includes(s + 1) || (x.scenes.length === 0 && s === 0)), scene.lines);
      return {
        backdrop: backdrops[s % backdrops.length],
        transition: s === 0 ? 'cut' : 'fade',
        cast: people.map((character, i) => ({ character, place: walksIn && i === 0 ? 'off left' : places[i], facing: character === input.host ? 'viewer' as const : i === people.length - 1 && i > 0 ? 'left' as const : 'right' as const, distance: people.length === 3 && i === 1 ? 'farther' as const : null, lift: null })),
        lines: scene.lines.map((line, i) => ({
          line: i + 1,
          pause: i === 0 ? (walksIn ? 1.8 : 0.6) : i === scene.lines.length - 1 ? 0.7 : 0.3,
          expression: mood(line.text),
          shot: people.length === 0 || i === 0 ? null : i === scene.lines.length - 1 ? 'close' : i % 2 ? 'medium' : 'full',
          sees: input.items.filter((x) => lineOf(x, [line]) >= 0).map((x) => x.name).join(', '),
          shotOn: isPerson(line.character) ? line.character : people[0] ?? null,
        })),
        actions: [
          ...(walksIn ? [{ character: people[0], action: 'walkTo' as const, line: 0, delay: 0, seconds: 2, to: places[0], facing: null, distance: null, lift: null }] : []),
          ...scene.lines.flatMap((line, i) => (!isPerson(line.character) ? [] : [{
            character: line.character, action: /!/.test(line.text) ? 'cheer' as const : /\?/.test(line.text) ? 'think' as const : 'nod' as const,
            line: i + 1, delay: 0.3, seconds: 1.5, to: null, facing: null, distance: null, lift: null,
          }])),
        ],
        reactions: scene.lines.flatMap((line, i) => people.filter((c) => c !== line.character).slice(0, 1).map((character) => (
          { character, expression: mood(line.text) === 'happy' ? 'surprised' as const : 'worried' as const, line: i + 1, delay: 0.6, seconds: 1.8 }))),
        shows: staged.shows,
        // Clouds drift by themselves.
        moves: [...staged.moves, ...(place?.build === 'pieces' ? place.pieces.filter((x) => /cloud/i.test(x.name)).map((x): Move => ({ item: x.name, line: 0, delay: 0, seconds: 8, to: 'far right', lift: null, size: null })) : [])],
        pieces: place?.build === 'pieces' && first ? place.pieces.map((x, i) => (/tree|bush|plant|banner/i.test(x.name)
          ? { piece: x.name, place: i % 2 ? 'far right' as const : 'far left' as const, distance: 'near' as const, lift: 0, size: 1 }
          : { piece: x.name, place: i % 2 ? 'left' as const : 'center' as const, distance: 'far' as const, lift: /cloud/i.test(x.name) ? 1.2 : 0, size: 0.45 })) : [],
      };
    }),
  };
}

/** Whatever is asked, it moves in close on the first line. */
function scene({ scene: before }: StoryInput['scene']): SceneReply {
  const first = before.clips.find((c) => c.type === 'dialogue');
  return {
    ...before,
    clips: [...before.clips, {
      id: `demo-${before.clips.length}`, type: 'camera', character: first?.character ?? before.cast[0]?.character ?? null, text: null, action: null, toX: null, toY: null, toDepth: null, toSize: null, enter: null, exit: null, until: null,
      facing: null, expression: null, shot: 'close', ease: 0.4, at: 0, anchor: first?.id ?? null, edge: first ? 'start' : null, duration: 2,
    }],
  };
}

const translation = ({ to, lines }: StoryInput['translation']): TranslationReply =>
  ({ lines: lines.map(({ id, text }) => ({ id, text: `(${to}) ${text}` })) });

type Written = DrawingReply['shapes'][number];
const part = (id: string, type: Written['type'], shape: string | number[], fill: string, strokeWidth = 12): Written => ({
  id, type, d: typeof shape === 'string' ? shape : null, numbers: typeof shape === 'string' ? null : shape, fill, stroke: 'outline', strokeWidth,
});
/** The one thing the demo can draw. */
const CAR: DrawingReply = {
  colors: [
    { name: 'body', hex: '#d64545' }, { name: 'glass', hex: '#cfe9f5' }, { name: 'tyre', hex: '#3b3444' }, { name: 'hub', hex: '#d9d9de' },
    { name: 'light', hex: '#ffd866' }, { name: 'outline', hex: '#2b2233' },
  ],
  shapes: [
    part('body', 'path', 'M60 380V280Q60 235 110 228L250 205 345 105Q365 80 405 80H590Q625 80 650 105L745 205 890 228Q940 238 940 285V380Q940 395 925 395H75Q60 395 60 380Z', 'body'),
    part('window-back', 'path', 'M325 205 390 135Q396 128 408 128H480V205Z', 'glass'),
    part('window-front', 'path', 'M520 128H590Q602 128 610 136L672 205H520Z', 'glass'),
    part('door-handle', 'rect', [525, 245, 62, 16, 8], 'hub', 6),
    part('headlight', 'ellipse', [905, 285, 22, 30], 'light', 8),
    part('wheel-back', 'circle', [255, 395, 78], 'tyre'), part('hub-back', 'circle', [255, 395, 32], 'hub', 8),
    part('wheel-front', 'circle', [745, 395, 78], 'tyre'), part('hub-front', 'circle', [745, 395, 32], 'hub', 8),
  ],
};
/** One car for each thing, every one in another colour. */
const drawings = ({ things }: StoryInput['drawings']): DrawingsReply => ({
  drawings: things.map(({ name }, i) => ({ ...CAR, name, colors: CAR.colors.map((c) => (c.name === 'body' ? { ...c, hex: ['#d64545', '#3f7fbf', '#f2b632', '#4f8a6b'][i % 4] } : c)) })),
});
const plain = { behind: [], hides: null, sleeves: null };
const seen = { behind: [], hides: null };
/** The demo has one of each, and a crown for kings and queens. */
const WORN: Record<'hair' | 'hat' | 'crown' | 'top', PartReply> = {
  hair: {
    ...plain, behind: ['plait-1', 'plait-2', 'plait-3', 'tie', 'tuft'], colors: [{ name: 'hair', hex: '#5a3422' }, { name: 'ribbon', hex: '#e8543f' }, { name: 'outline', hex: '#2b2233' }],
    shapes: [
      part('tuft', 'path', 'M-150 188Q-172 236 -148 262Q-114 240 -118 188Z', 'hair', 8), part('tie', 'rect', [-152, 170, 40, 24, 10], 'ribbon', 8),
      part('plait-3', 'ellipse', [-130, 142, 27, 34], 'hair', 8), part('plait-2', 'ellipse', [-122, 90, 32, 37], 'hair', 8), part('plait-1', 'ellipse', [-104, 36, 35, 40], 'hair', 8),
      part('fringe', 'path', 'M-102 14Q-130 -122 0 -122Q114 -120 100 -34Q40 -88 -6 -58Q-46 -42 -60 8Q-80 30 -102 14Z', 'hair', 8),
    ],
    front: {
      ...seen, behind: ['plait', 'tie', 'tuft'], shapes: [
        part('tuft', 'path', 'M80 188Q58 236 82 262Q116 240 112 188Z', 'hair', 8), part('tie', 'rect', [76, 170, 40, 24, 10], 'ribbon', 8), part('plait', 'path', 'M60 20Q140 60 122 176H74Q96 100 40 60Z', 'hair', 8),
        part('fringe', 'path', 'M-104 14Q-128 -122 0 -122Q128 -122 104 14Q90 -36 56 -56Q0 -78 -56 -56Q-90 -36 -104 14Z', 'hair', 8),
      ],
    },
  },
  hat: {
    ...plain, hides: { left: -52, right: -52 }, colors: [{ name: 'straw', hex: '#f0d28a' }, { name: 'band', hex: '#c0392b' }, { name: 'outline', hex: '#2b2233' }],
    shapes: [
      part('crown', 'path', 'M-86 -52L-78 -150Q0 -186 78 -150L86 -52Z', 'straw', 8), part('band', 'path', 'M-88 -56L-85 -92Q0 -76 85 -92L88 -56Q0 -40 -88 -56Z', 'band', 8),
      part('brim', 'path', 'M-172 -58Q0 -22 172 -58Q160 -34 0 -28Q-160 -34 -172 -58Z', 'straw', 8),
    ],
    front: {
      behind: [], hides: { left: -52, right: -52 }, shapes: [
        part('crown', 'path', 'M-86 -52L-78 -150Q0 -186 78 -150L86 -52Z', 'straw', 8), part('band', 'path', 'M-88 -56L-85 -92Q0 -76 85 -92L88 -56Q0 -40 -88 -56Z', 'band', 8),
        part('brim', 'path', 'M-178 -58Q0 -22 178 -58Q160 -30 0 -26Q-160 -30 -178 -58Z', 'straw', 8),
      ],
    },
  },
  crown: {
    ...plain, colors: [{ name: 'gold', hex: '#f2b632' }, { name: 'jewel', hex: '#c0392b' }, { name: 'outline', hex: '#2b2233' }],
    shapes: [
      part('points', 'path', 'M-94 -58L-104 -170L-58 -122L0 -196L58 -122L104 -170L94 -58Q0 -34 -94 -58Z', 'gold', 8),
      part('jewel-middle', 'circle', [6, -96, 15], 'jewel', 6), part('jewel-back', 'circle', [-52, -90, 10], 'jewel', 6), part('jewel-front', 'circle', [60, -90, 10], 'jewel', 6),
    ],
    front: {
      ...seen, shapes: [
        part('points', 'path', 'M-96 -58L-106 -170L-58 -122L0 -196L58 -122L106 -170L96 -58Q0 -34 -96 -58Z', 'gold', 8),
        part('jewel-middle', 'circle', [0, -96, 15], 'jewel', 6), part('jewel-left', 'circle', [-58, -90, 10], 'jewel', 6), part('jewel-right', 'circle', [58, -90, 10], 'jewel', 6),
      ],
    },
  },
  top: {
    ...plain, sleeves: { length: 'long', color: 'top' }, colors: [{ name: 'top', hex: '#3f7fbf' }, { name: 'shirt', hex: '#f4f1ea' }, { name: 'button', hex: '#f2b632' }, { name: 'outline', hex: '#2b2233' }],
    shapes: [
      part('coat', 'path', 'M-104 60Q-106 -6 -40 -6H40Q106 -6 104 60L118 404Q0 424 -118 404Z', 'top', 10), part('shirt', 'path', 'M-4 -6H62L34 150Z', 'shirt', 8),
      part('front', 'path', 'M34 150L40 412', 'top', 8), part('button-1', 'circle', [58, 196, 9], 'button', 5), part('button-2', 'circle', [60, 256, 9], 'button', 5), part('button-3', 'circle', [62, 316, 9], 'button', 5),
    ],
    front: {
      ...seen, shapes: [
        part('coat', 'path', 'M-104 60Q-106 -6 -40 -6H40Q106 -6 104 60L118 404Q0 424 -118 404Z', 'top', 10), part('shirt', 'path', 'M-34 -6H34L0 150Z', 'shirt', 8),
        part('front', 'path', 'M0 150V412', 'top', 8), part('button-1', 'circle', [22, 196, 9], 'button', 5), part('button-2', 'circle', [22, 256, 9], 'button', 5), part('button-3', 'circle', [22, 316, 9], 'button', 5),
      ],
    },
  },
};
const worn = ({ slot, words, character }: StoryInput['part']): PartReply => WORN[slot === 'hat' && /crown|king|queen|royal/i.test(`${words} ${character.name}`) ? 'crown' : slot];
/** Gives the first colour that is not the character's own another shade. */
function reworn({ drawing }: { drawing: DrawingReply }): RepartReply {
  const { name, hex } = drawing.colors.find((c) => !followsLook(c.name) && c.name !== 'outline') ?? { name: 'outline', hex: '#2b2233' };
  return { colors: [{ name, hex: REPAINTS[(REPAINTS.indexOf(hex) + 1) % REPAINTS.length] }], set: [], remove: [], behind: null, hides: null, sleeves: null, front: null };
}

const REPAINTS = ['#3f7fbf', '#4f8a6b', '#f2b632', '#8d5fd3', '#d64545'];

/** Repaints the first colour that is not the outline, and puts a lamp on top. */
function redrawing({ drawing }: { drawing: DrawingReply }): RedrawingReply {
  const main = drawing.colors.find((c) => c.name !== 'outline');
  const last = drawing.shapes.at(-1)!;
  const { view } = (newDrawing(drawing) as { drawing: Drawing }).drawing;
  const size = view.height * 0.09;
  const lamp = drawing.shapes.some((s) => s.id === 'lamp');
  return {
    colors: [...(main ? [{ name: main.name, hex: REPAINTS[(REPAINTS.indexOf(main.hex) + 1) % REPAINTS.length] }] : []), { name: 'lamp', hex: '#ffd866' }, { name: 'outline', hex: '#2b2233' }],
    set: lamp ? [] : [{ ...part('lamp', 'circle', [view.x + view.width / 2, view.y, size], 'lamp', size / 4), above: last.id }],
    remove: [],
  };
}

/** The demo's answer to a piece of story work, or undefined for anything else. */
export function demoStory(name: string, input: any): unknown {
  const answers: Record<StoryTask, () => unknown> = {
    search: () => FOUND, facts: () => facts(input), script: () => script(input), items: () => items(input), additions: () => additions(input), showing: () => showing(input), storyboard: () => storyboard(input), scene: () => scene(input), translation: () => translation(input),
    guide: () => guide(input), drawing: () => CAR, drawings: () => drawings(input), redrawing: () => redrawing(input), part: () => worn(input), front: () => ({ ...worn(input).front, colors: worn(input).colors }), repart: () => reworn(input),
  };
  return Object.hasOwn(answers, name) ? answers[name as StoryTask]() : undefined;
}
