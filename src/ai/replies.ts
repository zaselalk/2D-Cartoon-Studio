/**
 * The forms AI fills in, and what it is told to fill them from. They stay simple,
 * because not every service can hold a model to limits and patterns: `storyboard.ts`
 * turns whatever fits these into a valid project.
 */
import { z } from 'zod';
import { drawingReply, drawingSchema, type DrawingReply, type RedrawingReply } from '../document/drawing.ts';
import { type FrontReply, PART_SLOTS, type PartReply, partSchema, type RepartReply } from '../document/parts.ts';
import { ACTIONS, BACKGROUNDS, BUILDS, EFFECTS, EXPRESSIONS, FACINGS, HAIR_STYLES, PICTURE_MOTIONS, PLACE_VIEWS, SHOTS, TELLINGS, TEXT_POSITIONS, TEXT_STYLES, THING_VIEWS } from '../document/schema.ts';

/** Things drawn in one request. With more of them each gets less care. */
export const MOST_AT_ONCE = 4;
export const PLACES = ['off left', 'far left', 'left', 'center', 'right', 'far right', 'off right'] as const;
/** How far from us people stand. */
export const DISTANCES = ['near', 'usual', 'farther', 'far'] as const;
export type Place = (typeof PLACES)[number];

const text = z.string().trim().min(1);
const color = z.string().describe('Hex colour such as #e8543f');
const side = z.enum(['left', 'right']);
const facing = z.enum(FACINGS).describe('viewer looks at us');

const height = z.number().describe('How tall it looks compared with an adult, who is 1');

const thingView = z.enum(THING_VIEWS);
const why = z.string().describe('Why we see it, in a few words, such as "it is what the king is proud of"');
const sight = {
  landmark: z.string().nullable().describe('The one thing that makes this place what it is and must be recognised, such as "the huge flat-topped rock". Null if there is none'),
  scale: z.string().nullable().describe('How large the place and its landmark are, compared with a person'),
  view: z.enum(PLACE_VIEWS).describe('From where we see it: level, looking up from low down, from far away, from high up, or inside'),
  light: z.string().describe('Time of day and light, in a few words'),
};
/** What all pictures have in common. */
const guide = z.object({
  setting: z.string().describe('Place and time, with what that means for buildings, plants and clothes'),
  look: z.string().describe('Shapes, materials and patterns that come back everywhere'),
  colors: z.array(z.object({ name: text.describe('What it is for, such as "rock" or "royal red"'), hex: color })).describe('Five to eight colours that everything is built from'),
  light: z.string().describe('The usual light'),
  avoid: z.string().describe('What would not belong, such as things from another time or country'),
});
const asked = z.array(z.object({
  what: text.describe('In a few words of the idea itself'), shownBy: z.string().nullable().describe('Exactly the name of the character, item, place or piece that shows it. Null if nothing does'),
})).describe('Everything the idea asks by name to see, also what you left out. Empty if it names nothing');

/** Something to see besides the people. */
const item = z.object({
  kind: z.enum(['thing', 'picture', 'text']),
  name: text.describe('A short name. For text, exactly the words to show'),
  description: z.string().describe('What it looks like, in English, for whoever draws or paints it. Empty for text'),
  height: height.nullable().describe('Only for a thing: how tall it is compared with an adult, who is 1'),
  style: z.enum(TEXT_STYLES).nullable().describe('Only for text'),
  scenes: z.array(z.number()).describe('Numbers of the scenes it belongs in'),
  facts: z.array(z.number()).describe('Numbers of the facts it shows'),
  view: thingView.nullable().describe('Only for a thing: from where it is easiest to recognise. The corner shows its front and one side'),
  why,
});

export const factsReply = z.object({
  facts: z.array(z.object({
    text: text.describe('One fact, in one short sentence of your own'),
    from: z.enum(['notes', 'web']),
    source: z.number().nullable().describe('Number of the source that says so, or null'),
  })),
});

export const itemsReply = z.object({ items: z.array(item) });

const sounds = z.object({ gender: z.enum(['female', 'male', 'any']), tone: z.string().describe('One to three words, such as "warm, calm" or "young, excited"') }).describe('How their voice should sound');

export const scriptReply = z.object({
  title: text,
  telling: z.enum(TELLINGS),
  narrator: z.object({ name: text, about: z.string().describe('How the narrator sounds, in one sentence'), sounds }).nullable(),
  characters: z.array(z.object({
    name: text,
    about: z.string().describe('One sentence on who they are and how they talk'), sounds,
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
    clothes: z.string().nullable().describe('Only if a plain top does not say who they are: what they wear on the upper body, such as "open white doctor\'s coat over a blue shirt". Otherwise null'),
    hat: z.string().nullable().describe('Only if it says who they are, such as "golden crown with red stones". Otherwise null'),
  })),
  guide: guide.describe('What all pictures have in common'),
  items: z.array(item).describe('Things, pictures and text to show'),
  places: z.array(z.object({
    name: text,
    description: text.describe('What the place looks like, without people, for a background painter'),
    build: z.enum(['one picture', 'pieces']),
    why: z.string().describe('Why it is best made that way, in a few words'),
    ...sight,
    pieces: z.array(z.object({ name: text, description: text, height, view: thingView })).describe('Two to five things that could stand in it, never the landmark'),
  })),
  asked,
  scenes: z.array(z.object({
    title: text,
    place: text.describe('A name from places'),
    lines: z.array(z.object({
      character: text.describe('A name from characters, or the name of the narrator'), text, facts: z.array(z.number()).describe('Numbers of the facts it uses'),
    })),
  })).min(1),
});

/** Goes with the script when there is a library to choose from. */
const picks = z.array(z.object({
  name: text.describe('The name in your script of the character, item, place or piece'), item: z.number().describe('Its number in the library'),
  way: z.enum(['use', 'extend']).describe('"use" if it fits as it is, "extend" if something about it has to be different'),
  why: z.string().describe('Why it fits, in one short sentence for the user'),
  change: z.string().nullable().describe('Only for "extend": what has to be different, in English, for whoever draws or paints it'),
})).describe('What comes from the library. Empty if nothing in it fits');
export const scriptWithLibraryReply = scriptReply.extend({ library: picks });

/** For a cartoon from before there were art guides. */
export const guideReply = z.object({
  guide,
  places: z.array(z.object({ name: text.describe('A name from places'), ...sight })),
  items: z.array(z.object({ name: text.describe('A name from items'), view: thingView, why })),
  asked,
});

/** What people can do without going anywhere. */
const GESTURES = ['wave', 'point', 'nod', 'shakeHead', 'jump', 'cheer', 'think'] as const satisfies readonly (typeof ACTIONS)[number][];
const sees = z.string().describe('What we see while this line is spoken that shows what it says, in a few words: an item, an action or a new place. Empty if we only see someone talk');

const distance = z.enum(DISTANCES).nullable();
/** When something is in view, and how. */
const show = z.object({
  item: text.describe('A name from items'),
  line: z.number().describe('Line it appears with, or 0 for the start of the scene'),
  delay: z.number().describe('Seconds after that line begins'),
  until: z.number().nullable().describe('Line at whose beginning it is gone again, or null to stay until the scene ends'),
  enter: z.enum(EFFECTS),
  exit: z.enum(EFFECTS),
  place: z.enum(PLACES).nullable().describe('Only for a thing'),
  facing: side.nullable().describe('Only for a thing'),
  lift: z.number().nullable().describe('Only for a thing: how far above the ground, in heights of an adult. Usually 0'),
  size: z.number().nullable().describe('Only for a thing: 1 is its usual size'),
  front: z.boolean().nullable().describe('For a thing: in front of the people. For a picture: true hides the scene, false puts it behind the people'),
  motion: z.enum(PICTURE_MOTIONS).nullable().describe('Only for a picture'),
  position: z.enum(TEXT_POSITIONS).nullable().describe('Only for text'),
});
const move = z.object({
  item: text.describe('The name of a thing, or of a piece of the place of the scene'),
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
    cast: z.array(z.object({
      character: text, place: z.enum(PLACES), facing,
      distance: distance.describe('How far from us they stand. Null is as usual'), lift: z.number().nullable().describe('How high the top of what they stand on is, in heights of an adult. Null on the ground'),
    })),
    lines: z.array(z.object({
      line: z.number().describe('Number of the line'),
      pause: z.number().describe('Seconds of silence before it'),
      expression: z.enum(EXPRESSIONS).describe("The speaker's face"),
      shot: z.enum(SHOTS).nullable().describe('New camera shot as the line begins, or null to keep the current one'),
      shotOn: z.string().nullable().describe('The person or thing a full, medium or close shot looks at'),
      sees,
    })),
    actions: z.array(z.object({
      character: text,
      action: z.enum(ACTIONS),
      line: z.number().describe('Line it goes with, or 0 for the start of the scene'),
      delay: z.number().describe('Seconds after that line begins'),
      seconds: z.number(),
      to: z.enum(PLACES).nullable().describe('Only for walkTo'),
      facing: facing.nullable().describe('Only for turn'),
      distance: distance.describe('Only for walkTo: how far from us they end up. Null stays as far as they are'),
      lift: z.number().nullable().describe('Only for walkTo: height they end up at, in heights of an adult, such as the top of stairs. Null stays at the height they are'),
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

/** What is shown in lines that so far were only spoken. */
export const showingReply = z.object({
  items: z.array(item).describe('Only what is new. Empty if what there is already will do'),
  lines: z.array(z.object({ scene: z.number(), line: z.number(), sees })).describe('One for each line that was asked about'),
  shows: z.array(show.extend({ scene: z.number().describe('Number of the scene') })),
  moves: z.array(move.extend({ scene: z.number() })),
  actions: z.array(z.object({ scene: z.number(), line: z.number(), character: text, action: z.enum(GESTURES), delay: z.number().describe('Seconds after that line begins'), seconds: z.number() })),
});

export const sceneReply = z.object({
  title: text,
  transition: z.enum(['cut', 'fade']),
  cast: z.array(z.object({
    character: text, x: z.number(), facing, y: z.number().describe('Height of what they stand on. Usually 0'), depth: z.number().describe('How far away: 0 as usual, up to 0.8 far away, down to -0.4 nearer to us'),
  })).describe('People'),
  items: z.array(z.object({
    item: text, x: z.number(), y: z.number().describe('Height above the ground'), size: z.number(), facing: side, front: z.boolean(),
  })).describe('Things, pictures and text in this scene. Only things have a place and size'),
  clips: z.array(z.object({
    id: z.string().describe('Keep the id of a clip that stays; give new clips a new one'),
    type: z.enum(['dialogue', 'action', 'expression', 'camera', 'show', 'move']),
    character: z.string().nullable().describe('Who or what it is about, or what the camera follows'),
    text: z.string().nullable().describe('Words of a dialogue clip'),
    action: z.enum(ACTIONS).nullable(),
    toX: z.number().nullable().describe('Only for walkTo and move'),
    toY: z.number().nullable().describe('Only for walkTo and move: height above the ground'),
    toDepth: z.number().nullable().describe('Only for walkTo: how far away they end up, like depth. Null stays as far as they are'),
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

/** Several drawings in one answer. Each is checked on its own, so that one that fails does not cost the others. */
export const drawingsReply = z.object({ drawings: z.array(drawingReply.extend({ name: text.describe('Exactly the name of the thing') })) });

export const translationReply = z.object({ lines: z.array(z.object({ id: z.string(), text })) });

export type DrawingsReply = z.infer<typeof drawingsReply>;
export type FactsReply = z.infer<typeof factsReply>;
export type ItemsReply = z.infer<typeof itemsReply>;
export type GuideReply = z.infer<typeof guideReply>;
export type AdditionsReply = z.infer<typeof additionsReply>;
export type ShowingReply = z.infer<typeof showingReply>;
export type ScriptReply = z.infer<typeof scriptReply> & { library?: z.infer<typeof picks> };
export type StoryboardReply = z.infer<typeof storyboardReply>;
export type SceneReply = z.infer<typeof sceneReply>;
export type TranslationReply = z.infer<typeof translationReply>;

const short = z.string().max(2000);
const shape = z.enum(['vertical', 'widescreen', 'square']);
const maybe = short.nullish();
const plainPiece = z.object({ name: short, description: short, height: z.number(), view: thingView.nullish() });
const plainItem = z.object({
  kind: z.enum(['thing', 'picture', 'text']), name: short, description: short, height: z.number().nullable(), style: z.string().nullable(), scenes: z.array(z.number()), facts: z.array(z.number()),
  view: thingView.nullish(), why: maybe,
});
const plainScript = z.object({
  narrator: z.object({ name: short, about: short, voice: maybe }).nullable(),
  characters: z.array(z.object({ name: short, about: short, voice: maybe, clothes: maybe, hat: maybe })),
  items: z.array(plainItem),
  places: z.array(z.object({
    name: short, description: short, build: z.enum(['one picture', 'pieces']), landmark: maybe, scale: maybe, view: z.enum(PLACE_VIEWS).nullish(), light: maybe, pieces: z.array(plainPiece),
  })),
  scenes: z.array(z.object({ title: short, place: short, lines: z.array(z.object({ character: short, text: short, facts: z.array(z.number()) })) })),
});
export type PlainScript = z.infer<typeof plainScript>;

/** A page that was found, with where in the text it is cited marked as [1], [2] and so on. */
const source = z.object({ url: short, title: short });
export type Source = z.infer<typeof source>;
/** What searching the web brings back: prose, not yet facts. */
export interface Findings { text: string; sources: Source[] }

const toDraw = z.object({
  name: short, about: z.string().max(4000), view: thingView,
  /** Where it is seen, and what else is there. */
  where: maybe, beside: z.array(short).optional(), size: maybe, why: maybe,
});
const plainGuide = z.object({ setting: short, look: short, light: short, avoid: short, colors: z.array(z.object({ name: short, hex: z.string().max(20) })) });
const together = { style: short, guide: plainGuide.optional() };
const drawn = toDraw.extend(together);

const worn = z.object({
  slot: z.enum(PART_SLOTS), /** What it should look like. */ words: z.string().trim().min(1, 'Say what it should look like.').max(2000),
  character: z.object({ name: short, about: short }), ...together,
});

const topic = z.string().trim().min(1, 'Describe your idea first.').max(5000);

const staged = z.object({ title: short, place: short, people: z.array(z.object({ name: short, at: z.enum(PLACES) })), showing: z.array(short) });
const spoken = z.object({ character: short, text: short });

/** What the page sends for each kind of story work. */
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
    /** How it is drawn, and the art guide so far. */
    style: short.optional(), guide: plainGuide.optional(),
    /** What the user has already, numbered from 1 in the reply. */
    library: z.array(z.object({ kind: z.enum(['character', 'thing', 'place', 'picture']), name: short, description: short, otherStyle: z.literal(true).optional() })).max(100).optional(),
  }),
  items: plainScript,
  guide: z.object({
    topic: z.string().max(5000), style: short, characters: z.array(z.object({ name: short, description: short })),
    places: z.array(z.object({ name: short, description: short, pieces: z.array(short) })),
    items: z.array(z.object({ kind: z.enum(['thing', 'picture', 'text']), name: short, description: short })), lines: z.array(short),
  }),
  /** The host is the one who explains it all to us. */
  storyboard: plainScript.extend({ shape, note: short, host: maybe }),
  additions: z.object({
    shape, items: z.array(plainItem).min(1),
    scenes: z.array(staged.extend({ lines: z.array(spoken) })),
  }),
  /** `bare` lines are the ones that need something to see. */
  showing: z.object({ shape, topic: z.string().max(5000), items: z.array(plainItem), scenes: z.array(staged.extend({ lines: z.array(spoken.extend({ bare: z.boolean() })) })) }),
  scene: z.object({
    shape, language: short, instruction: z.string().trim().min(1, 'Say what to change.').max(2000),
    elements: z.array(z.object({ name: short, kind: z.string() })), scene: sceneReply,
  }),
  translation: z.object({ from: short, to: short, lines: z.array(z.object({ id: short, character: short, text: short })).min(1) }),
  drawing: drawn,
  /** Several at once, which costs less and lets them share their colours. */
  drawings: z.object({ things: z.array(toDraw).min(1).max(MOST_AT_ONCE), ...together }),
  redrawing: drawn.extend({ change: z.string().trim().min(1, 'Say what to change.').max(2000), drawing: drawingSchema }),
  part: worn,
  /** The same as an existing one, seen from the front. */
  front: worn.extend({ part: partSchema }),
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
  showing: ShowingReply;
  script: ScriptReply;
  storyboard: StoryboardReply;
  scene: SceneReply;
  translation: TranslationReply;
  guide: GuideReply;
  drawing: DrawingReply;
  drawings: DrawingsReply;
  redrawing: RedrawingReply;
  part: PartReply;
  front: FrontReply;
  repart: RepartReply;
}
