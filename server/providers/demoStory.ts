/** The demo's side of making a story: one sample script, and simple rules in place of a director. */
import { type Drawing, type DrawingReply, newDrawing, type RedrawingReply } from '../../src/document/drawing.ts';
import type { SceneReply, ScriptReply, StoryboardReply, StoryInput, StoryTask, TranslationReply } from '../../src/ai/replies.ts';

const SCRIPT: ScriptReply = {
  title: 'The Honest Robot',
  characters: [
    {
      name: 'Pip', about: 'A ten-year-old inventor who talks fast and never doubts herself', age: 'child', build: 'slim',
      skin: '#c98a5e', hair: '#2a1a16', hairStyle: 'bun', top: '#f2b632', bottom: '#2f4a7a', shoes: '#8c3b2e', glasses: true, beard: false,
    },
    {
      name: 'Grandpa Joe', about: 'Her calm grandfather, who has seen many inventions fail', age: 'adult', build: 'stocky',
      skin: '#f2c9a0', hair: '#d9d9de', hairStyle: 'short', top: '#4f8a6b', bottom: '#5a4632', shoes: '#3a2b2b', glasses: false, beard: true,
    },
  ],
  scenes: [
    {
      title: 'Big news', place: 'A quiet village street in the morning, small houses with coloured doors, trees and a low garden wall',
      lines: [
        { character: 'Pip', text: 'Grandpa! I built a robot that can only tell the truth!' },
        { character: 'Grandpa Joe', text: 'Oh dear. Did it say anything about my singing?' },
        { character: 'Pip', text: 'It asked me to hide your guitar.' },
      ],
    },
    {
      title: 'The question', place: 'A cosy living room with a big window, a round rug, shelves full of odd inventions and warm light',
      lines: [
        { character: 'Grandpa Joe', text: 'So where is this honest robot of yours?' },
        { character: 'Pip', text: 'It left. I asked if I was the best inventor in the world.' },
        { character: 'Grandpa Joe', text: 'And what did it say?' },
        { character: 'Pip', text: 'It said the best one built the inventor. That is you, Grandpa.' },
      ],
    },
  ],
};

type Expression = StoryboardReply['scenes'][number]['lines'][number]['expression'];
const mood = (text: string): Expression => (/!/.test(text) ? 'happy' : /\?/.test(text) ? 'surprised' : 'neutral');

function storyboard(input: { scenes: { lines: { character: string; text: string }[] }[]; characters: { name: string }[] }): StoryboardReply {
  const backdrops = ['street', 'room', 'night'] as const;
  return {
    scenes: input.scenes.map((scene, s) => {
      const spoken = [...new Set(scene.lines.map((l) => l.character))];
      const people = (spoken.length ? spoken : input.characters.map((c) => c.name)).slice(0, 3);
      const places = people.length === 1 ? ['center'] as const : people.length === 2 ? ['left', 'right'] as const : ['far left', 'center', 'far right'] as const;
      const walksIn = s === 0 && people.length > 1;
      return {
        backdrop: backdrops[s % backdrops.length],
        transition: s === 0 ? 'cut' : 'fade',
        cast: people.map((character, i) => ({ character, place: walksIn && i === 0 ? 'off left' : places[i], facing: i === people.length - 1 && i > 0 ? 'left' : 'right' })),
        lines: scene.lines.map((line, i) => ({
          line: i + 1,
          pause: i === 0 ? (walksIn ? 1.8 : 0.6) : i === scene.lines.length - 1 ? 0.7 : 0.3,
          expression: mood(line.text),
          shot: i === 0 ? null : i === scene.lines.length - 1 ? 'close' : i % 2 ? 'medium' : 'wide',
          shotOn: line.character,
        })),
        actions: [
          ...(walksIn ? [{ character: people[0], action: 'walkTo' as const, line: 0, delay: 0, seconds: 2, to: places[0], facing: null }] : []),
          ...scene.lines.map((line, i) => ({
            character: line.character, action: /!/.test(line.text) ? 'cheer' as const : /\?/.test(line.text) ? 'think' as const : 'nod' as const,
            line: i + 1, delay: 0.3, seconds: 1.5, to: null, facing: null,
          })),
        ],
        reactions: scene.lines.flatMap((line, i) => people.filter((c) => c !== line.character).slice(0, 1).map((character) => (
          { character, expression: mood(line.text) === 'happy' ? 'surprised' as const : 'worried' as const, line: i + 1, delay: 0.6, seconds: 1.8 }))),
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
      id: `demo-${before.clips.length}`, type: 'camera', character: first?.character ?? before.cast[0]?.character ?? null, text: null, action: null, toX: null,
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
    script: () => SCRIPT, storyboard: () => storyboard(input), scene: () => scene(input), translation: () => translation(input),
    drawing: () => CAR, redrawing: () => redrawing(input),
  };
  return Object.hasOwn(answers, name) ? answers[name as StoryTask]() : undefined;
}
