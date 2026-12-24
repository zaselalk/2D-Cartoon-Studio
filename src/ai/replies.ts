/**
 * The forms AI fills in, and what it is told to fill them from. They stay simple,
 * because not every service can hold a model to limits and patterns: `storyboard.ts`
 * turns whatever fits these into a valid project.
 */
import { z } from 'zod';
import { drawingSchema, type DrawingReply, type RedrawingReply } from '../document/drawing.ts';
import { PART_SLOTS, type PartReply, partSchema, type RepartReply } from '../document/parts.ts';
import { ACTIONS, BACKGROUNDS, BUILDS, EFFECTS, EXPRESSIONS, HAIR_STYLES, PICTURE_MOTIONS, SHOTS, TELLINGS, TEXT_POSITIONS, TEXT_STYLES } from '../document/schema.ts';

export const PLACES = ['off left', 'far left', 'left', 'center', 'right', 'far right', 'off right'] as const;
export type Place = (typeof PLACES)[number];

const text = z.string().trim().min(1);
const color = z.string().describe('Hex colour such as #e8543f');
const facing = z.enum(['left', 'right']);

const height = z.number().describe('How tall it looks compared with an adult, who is 1');

/** Something to see besides the people. */
const item = z.object({
  kind: z.enum(['thing', 'picture', 'text']),
  name: text.describe('A short name. For text, exactly the words to show'),
  description: z.string().describe('What it looks like, in English, for whoever draws or paints it. Empty for text'),
  height: height.nullable().describe('Only for a thing: how tall it is compared with an adult, who is 1'),
  style: z.enum(TEXT_STYLES).nullable().describe('Only for text'),
  scenes: z.array(z.number()).describe('Numbers of the scenes it belongs in'),
  facts: z.array(z.number()).describe('Numbers of the facts it shows'),
});

export const factsReply = z.object({
  facts: z.array(z.object({
    text: text.describe('One fact, in one short sentence of your own'),
    from: z.enum(['notes', 'web']),
    source: z.number().nullable().describe('Number of the source that says so, or null'),
  })),
});

export const itemsReply = z.object({ items: z.array(item) });

export const scriptReply = z.object({
  title: text,
  telling: z.enum(TELLINGS),
  narrator: z.object({ name: text, about: z.string().describe('How the narrator sounds, in one sentence') }).nullable(),
  characters: z.array(z.object({
    name: text,
    about: z.string().describe('One sentence on who they are and how they talk'),
    age: z.enum(['child', 'teen', 'adult']),
    build: z.enum(BUILDS),
    skin: color,
    hair: color,
    hairStyle: z.enum(HAIR_STYLES),
    top: color,
    bottom: color,
    shoes: color,
    glasses: z.boolean(),
    beard: z.boolean(),
  })),
  items: z.array(item).describe('Things, pictures and text to show'),
  places: z.array(z.object({
    name: text,
    description: text.describe('What the place looks like, without people, for a background painter'),
    build: z.enum(['one picture', 'pieces']),
    why: z.string().describe('Why it is best made that way, in a few words'),
    pieces: z.array(z.object({ name: text, description: text, height })).describe('Two to five things it would be built from'),
  })),
  scenes: z.array(z.object({
    title: text,
    place: text.describe('A name from places'),
    lines: z.array(z.object({
      character: text.describe('A name from characters, or the name of the narrator'), text, facts: z.array(z.number()).describe('Numbers of the facts it uses'),
    })),
  })).min(1),
});

/** When something is in view, and how. */
const show = z.object({
  item: text.describe('A name from items'),
  line: z.number().describe('Line it appears with, or 0 for the start of the scene'),
  delay: z.number().describe('Seconds after that line begins'),
  until: z.number().nullable().describe('Line at whose beginning it is gone again, or null to stay until the scene ends'),
  enter: z.enum(EFFECTS),
  exit: z.enum(EFFECTS),
  place: z.enum(PLACES).nullable().describe('Only for a thing'),
  facing: facing.nullable().describe('Only for a thing'),
  lift: z.number().nullable().describe('Only for a thing: how far above the ground, in heights of an adult. Usually 0'),
  size: z.number().nullable().describe('Only for a thing: 1 is its usual size'),
  front: z.boolean().nullable().describe('For a thing: in front of the people. For a picture: true hides the scene, false puts it behind the people'),
  motion: z.enum(PICTURE_MOTIONS).nullable().describe('Only for a picture'),
  position: z.enum(TEXT_POSITIONS).nullable().describe('Only for text'),
});
const move = z.object({
  item: text.describe('The name of a thing'),
  line: z.number(),
  delay: z.number(),
  seconds: z.number(),
  to: z.enum(PLACES).nullable(),
  lift: z.number().nullable(),
  size: z.number().nullable(),
});
export type Show = z.infer<typeof show>;
export type Move = z.infer<typeof move>;

export const storyboardReply = z.object({
  scenes: z.array(z.object({
    backdrop: z.enum(BACKGROUNDS).describe('The nearest ready-made background, used until one is painted'),
    transition: z.enum(['cut', 'fade']).describe('How this scene begins'),
    cast: z.array(z.object({ character: text, place: z.enum(PLACES), facing })),
    lines: z.array(z.object({
      line: z.number().describe('Number of the line'),
      pause: z.number().describe('Seconds of silence before it'),
      expression: z.enum(EXPRESSIONS).describe("The speaker's face"),
      shot: z.enum(SHOTS).nullable().describe('New camera shot as the line begins, or null to keep the current one'),
      shotOn: z.string().nullable().describe('The person or thing a medium or close shot looks at'),
    })),
    actions: z.array(z.object({
      character: text,
      action: z.enum(ACTIONS),
      line: z.number().describe('Line it goes with, or 0 for the start of the scene'),
      delay: z.number().describe('Seconds after that line begins'),
      seconds: z.number(),
      to: z.enum(PLACES).nullable().describe('Only for walkTo'),
      facing: facing.nullable().describe('Only for turn'),
    })),
    reactions: z.array(z.object({
      character: text,
      expression: z.enum(EXPRESSIONS),
      line: z.number(),
      delay: z.number(),
      seconds: z.number(),
    })).describe('Faces of people who are listening'),
    shows: z.array(show),
    moves: z.array(move).describe('Things that glide somewhere, or grow or shrink'),
    pieces: z.array(z.object({
      piece: text.describe('A name from the pieces of its place'),
      place: z.enum(PLACES),
      distance: z.enum(['far', 'behind', 'near']).describe('Far away, just behind the people, or in front of them'),
      lift: z.number(),
      size: z.number(),
    })).describe('Only for a place built from pieces, in the first scene set there'),
  })).min(1),
});

/** Things that were left out of the scenes so far. */
export const additionsReply = z.object({
  shows: z.array(show.extend({ scene: z.number().describe('Number of the scene') })),
  moves: z.array(move.extend({ scene: z.number() })),
});

export const sceneReply = z.object({
  title: text,
  transition: z.enum(['cut', 'fade']),
  cast: z.array(z.object({ character: text, x: z.number(), facing })).describe('People'),
  items: z.array(z.object({
    item: text, x: z.number(), y: z.number().describe('Height above the ground'), size: z.number(), facing, front: z.boolean(),
  })).describe('Things, pictures and text in this scene. Only things have a place and size'),
  clips: z.array(z.object({
    id: z.string().describe('Keep the id of a clip that stays; give new clips a new one'),
    type: z.enum(['dialogue', 'action', 'expression', 'camera', 'show', 'move']),
    character: z.string().nullable().describe('Who or what it is about, or what the camera follows'),
    text: z.string().nullable().describe('Words of a dialogue clip'),
    action: z.enum(ACTIONS).nullable(),
    toX: z.number().nullable().describe('Only for walkTo and move'),
    toY: z.number().nullable().describe('Only for move: height above the ground'),
    toSize: z.number().nullable().describe('Only for move'),
    enter: z.enum(EFFECTS).nullable().describe('Only for show'),
    exit: z.enum(EFFECTS).nullable().describe('Only for show'),
    until: z.string().nullable().describe('Only for show: id of the dialogue clip at whose start it is gone, or "end" to stay until the scene ends. Null goes by duration'),
    facing: facing.nullable().describe('Only for turn'),
    expression: z.enum(EXPRESSIONS).nullable(),
    shot: z.enum(SHOTS).nullable(),
    ease: z.number().nullable().describe('Seconds a camera takes to glide in; 0 cuts'),
    at: z.number().describe('Start in seconds, from the scene start or from the anchor line'),
    anchor: z.string().nullable().describe('Id of the dialogue clip that `at` counts from'),
    edge: z.enum(['start', 'end']).nullable(),
    duration: z.number().nullable().describe('Seconds; null for dialogue'),
  })),
});

export const translationReply = z.object({ lines: z.array(z.object({ id: z.string(), text })) });

export type FactsReply = z.infer<typeof factsReply>;
export type ItemsReply = z.infer<typeof itemsReply>;
export type AdditionsReply = z.infer<typeof additionsReply>;
export type ScriptReply = z.infer<typeof scriptReply>;
export type StoryboardReply = z.infer<typeof storyboardReply>;
export type SceneReply = z.infer<typeof sceneReply>;
export type TranslationReply = z.infer<typeof translationReply>;

const short = z.string().max(2000);
const shape = z.enum(['vertical', 'widescreen', 'square']);
const plainPiece = z.object({ name: short, description: short, height: z.number() });
const plainItem = z.object({
  kind: z.enum(['thing', 'picture', 'text']), name: short, description: short, height: z.number().nullable(), style: z.string().nullable(), scenes: z.array(z.number()), facts: z.array(z.number()),
});
const plainScript = z.object({
  narrator: z.object({ name: short, about: short }).nullable(),
  characters: z.array(z.object({ name: short, about: short })),
  items: z.array(plainItem),
  places: z.array(z.object({ name: short, description: short, build: z.enum(['one picture', 'pieces']), pieces: z.array(plainPiece) })),
  scenes: z.array(z.object({ title: short, place: short, lines: z.array(z.object({ character: short, text: short, facts: z.array(z.number()) })) })),
});
export type PlainScript = z.infer<typeof plainScript>;

/** A page that was found, with where in the text it is cited marked as [1], [2] and so on. */
const source = z.object({ url: short, title: short });
export type Source = z.infer<typeof source>;
/** What searching the web brings back: prose, not yet facts. */
export interface Findings { text: string; sources: Source[] }

/** What the page sends for each kind of story work. */
const drawn = z.object({ name: short, about: z.string().max(4000), style: short });

const worn = z.object({
  slot: z.enum(PART_SLOTS), /** What it should look like. */ words: z.string().trim().min(1, 'Say what it should look like.').max(2000),
  character: z.object({ name: short, about: short }), style: short,
});

const topic = z.string().trim().min(1, 'Describe your idea first.').max(5000);

export const storyInputs = {
  /** Answered with `Findings` instead of a form. */
  search: z.object({ topic, notes: z.string().max(20_000) }),
  facts: z.object({ topic, notes: z.string().max(20_000), findings: z.string().max(60_000), sources: z.array(source).max(60) }),
  script: z.object({
    topic, tone: short, seconds: z.number().min(5).max(300), language: short, shape,
    /** Null leaves it to the writer. */
    telling: z.enum(TELLINGS).nullable(),
    /** In order, as the reply numbers them from 1. Without any, the story is made up. */
    facts: z.array(short),
    /** The present script and what to change about it, when it is being rewritten. */
    current: plainScript.nullable(), note: short,
  }),
  items: plainScript,
  storyboard: plainScript.extend({ shape, note: short }),
  additions: z.object({
    shape, items: z.array(plainItem).min(1),
    scenes: z.array(z.object({ title: short, place: short, people: z.array(z.object({ name: short, at: z.enum(PLACES) })), showing: z.array(short), lines: z.array(z.object({ character: short, text: short })) })),
  }),
  scene: z.object({
    shape, language: short, instruction: z.string().trim().min(1, 'Say what to change.').max(2000),
    elements: z.array(z.object({ name: short, kind: z.string() })), scene: sceneReply,
  }),
  translation: z.object({ from: short, to: short, lines: z.array(z.object({ id: short, character: short, text: short })).min(1) }),
  drawing: drawn,
  redrawing: drawn.extend({ change: z.string().trim().min(1, 'Say what to change.').max(2000), drawing: drawingSchema }),
  part: worn,
  repart: worn.extend({ change: z.string().trim().min(1, 'Say what to change.').max(2000), part: partSchema }),
};
export type StoryTask = keyof typeof storyInputs;
export const STORY_TASKS = Object.keys(storyInputs) as [StoryTask, ...StoryTask[]];
export type StoryInput = { [T in StoryTask]: z.infer<(typeof storyInputs)[T]> };
export interface StoryReply {
  search: Findings;
  facts: FactsReply;
  items: ItemsReply;
  additions: AdditionsReply;
  script: ScriptReply;
  storyboard: StoryboardReply;
  scene: SceneReply;
  translation: TranslationReply;
  drawing: DrawingReply;
  redrawing: RedrawingReply;
  part: PartReply;
  repart: RepartReply;
}
