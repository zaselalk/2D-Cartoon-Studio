/**
 * The project file. Everything the studio shows or exports comes from this one
 * document; the editor and the AI stages both work by changing it.
 */
import { z } from 'zod';
import { drawingSchema } from './drawing.ts';
import { partsSchema } from './parts.ts';

/** Older versions are upgraded by migrate.ts when they are read. */
export const SCHEMA_VERSION = 2;

const id = z.string().min(1).max(80);
const color = z.string().regex(/^#[0-9a-f]{6}$/i);
const seconds = z.number().min(0).max(3600);
/** Horizontal place in the world. 960 is the middle; see WORLD_CENTER in evaluate.ts. */
const worldX = z.number().min(-600).max(2600);
/** `viewer` is for characters: they look at us. */
export const FACINGS = ['left', 'right', 'viewer'] as const;
const facing = z.enum(FACINGS);

export const SHAPE_KEYS = ['vertical', 'widescreen', 'square'] as const;
export const MOUTH_SHAPES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'X'] as const;
export const ACTIONS = ['walkTo', 'turn', 'wave', 'point', 'nod', 'shakeHead', 'jump', 'cheer', 'think'] as const;
export const EXPRESSIONS = ['neutral', 'happy', 'sad', 'angry', 'surprised', 'worried'] as const;
export const SHOTS = ['wide', 'full', 'medium', 'close'] as const;
export const BACKGROUNDS = ['street', 'night', 'room'] as const;
export const HAIR_STYLES = ['short', 'long', 'bun', 'curly', 'bald'] as const;
export const BUILDS = ['slim', 'average', 'stocky'] as const;
export const ELEMENT_KINDS = ['character', 'narrator', 'thing', 'picture', 'text', 'place'] as const;
export const TEXT_STYLES = ['title', 'date', 'fact', 'label'] as const;
export const TEXT_POSITIONS = ['top', 'middle', 'bottom'] as const;
/** How the spoken words are written under the picture. `off` says that someone decided against them. */
export const CAPTION_LOOKS = ['outline', 'box', 'bright', 'off'] as const;
/** How a full-screen picture moves while it is shown. */
export const PICTURE_MOTIONS = ['still', 'zoomIn', 'zoomOut', 'panLeft', 'panRight'] as const;
/** How something comes into view or leaves it. */
export const EFFECTS = ['none', 'fade', 'pop', 'slide'] as const;
/** How a story is told: acted out, by a narrator over pictures, by a host who explains, or a mix. */
export const TELLINGS = ['acted', 'narrated', 'hosted', 'mixed'] as const;

const assetSchema = z.object({
  id,
  kind: z.enum(['image', 'audio']),
  /** File name inside the project's assets folder. */
  file: z.string().regex(/^[a-z0-9-]+\.[a-z0-9]+$/),
  name: z.string().max(200),
  duration: seconds.optional(),
  width: z.number().positive().optional(),
  height: z.number().positive().optional(),
});

const lookSchema = z.object({
  skin: color,
  hair: color,
  hairStyle: z.enum(HAIR_STYLES),
  top: color,
  bottom: color,
  shoes: color,
  build: z.enum(BUILDS),
  /** 1 is an adult; around 0.65 reads as a child. */
  height: z.number().min(0.5).max(1.25),
  glasses: z.boolean(),
  beard: z.boolean(),
});

/** The kinds of work AI does, each with its own choice of model. */
export const AI_JOBS = ['researcher', 'writer', 'director', 'translator', 'voice', 'background', 'drawer', 'illustrator'] as const;
export const JOB_KINDS = {
  researcher: 'text', writer: 'text', director: 'text', translator: 'text', voice: 'speech', background: 'image',
  /** Things made of shapes, described by a text model, and things and pictures painted by an image model. */
  drawer: 'text', illustrator: 'image',
} as const;

export const aiChoiceSchema = z.object({
  /** Id of a connection in this computer's AI settings. */
  connection: z.string().min(1).max(80),
  model: z.string().trim().min(1).max(200),
  voice: z.string().trim().min(1).max(200).optional(),
  /** Quicker and cheaper, for models that think before they write. Missing means as much as the model likes. */
  think: z.literal('less').optional(),
});

/** Older versions of a picture that are kept to go back to. */
export const MOST_EARLIER = 5;
/** From where a place is seen. Each of them leaves flat ground in front for characters to stand on. */
export const PLACE_VIEWS = ['level', 'low', 'far', 'high', 'inside'] as const;
export const THING_VIEWS = ['side', 'front', 'corner'] as const;
export type PlaceView = (typeof PLACE_VIEWS)[number];
export type ThingView = (typeof THING_VIEWS)[number];

/** What all art of a cartoon has in common, so that it belongs together. How it is drawn is the project's `style`. */
export const guideSchema = z.object({
  /** Where and when it takes place. */
  setting: z.string().max(500),
  /** What gives it its own look: shapes, materials, patterns. */
  look: z.string().max(500),
  light: z.string().max(300),
  avoid: z.string().max(500),
  colors: z.array(z.object({ name: z.string().max(40), hex: color })).max(10),
});
export type Guide = z.infer<typeof guideSchema>;

/** What makes a place recognisable. */
const sight = {
  /** The one thing that has to be seen there. It is always part of the painting. */
  landmark: z.string().max(200).optional(),
  scale: z.string().max(200).optional(),
  view: z.enum(PLACE_VIEWS).optional(),
  light: z.string().max(200).optional(),
};
const thingView = z.enum(THING_VIEWS).optional();
/** Why something is shown, for whoever draws or paints it. */
const why = z.string().max(300).optional();
/** Clothes that say who someone is, in words, for AI to draw. */
const wears = z.object({ hat: z.string().max(300), top: z.string().max(300) }).partial().optional();
/** The library item something is a copy of, and what that was like when it was copied. */
const from = z.object({ item: z.string().min(1).max(100), mark: z.string().max(40) }).optional();
/** What has to be different from how it looks now. It counts as not made until that is done. */
const change = z.string().max(500).optional();
/** What something looked like before it was made again, the latest first. */
const earlier = z.array(z.object({ assetId: id.optional(), drawing: drawingSchema.optional(), height: z.number().min(0.02).max(20).optional() })).max(MOST_EARLIER).optional();

/** How far down a picture the floor is, as a fraction. */
const ground = z.number().min(0.4).max(0.95);
/** Height above the ground, in world units. */
const lift = z.number().min(-1500).max(3000);
const scale = z.number().min(0.05).max(20);
/** 0 is where the characters usually are. Up to 1 is far away and shifts less with the camera; below 0 is in front of them. */
const depth = z.number().min(-0.6).max(0.95);

/**
 * Everything a cartoon is made of shares these. Each kind adds what only it needs,
 * and `src/elements` says what each kind can do and how it is posed and drawn.
 */
const elementBase = {
  id,
  name: z.string().max(80),
  /** Who or what it is. For things, pictures and places, also what to paint. */
  about: z.string().max(1000).optional(),
  /** Came from the script, so it goes again when a new script no longer has it. */
  scripted: z.literal(true).optional(),
  from,
};

/** How a speaker should sound. */
const sounds = z.object({ gender: z.enum(['female', 'male']).optional(), tone: z.string().max(80).optional() }).optional();
/** Without one, a speaker uses the voice job's choice. */
const voice = aiChoiceSchema.optional();

/** A thing standing in a place, such as a tree behind the characters. */
const pieceSchema = z.object({
  id,
  elementId: id,
  x: worldX,
  y: lift,
  scale,
  flip: z.boolean(),
  depth,
  /** Cannot be picked up in the picture, so that it stays put while others are moved. */
  locked: z.literal(true).optional(),
});

const elementSchema = z.discriminatedUnion('kind', [
  z.object({
    ...elementBase, kind: z.literal('character'), look: lookSchema, voice, sounds,
    /** Drawn by AI. Each takes the place of what the look says about it. */
    parts: partsSchema.optional(),
    wears,
  }),
  z.object({ ...elementBase, kind: z.literal('narrator'), voice, sounds }),
  z.object({
    ...elementBase,
    kind: z.literal('thing'),
    /** Its picture, usually with a see-through background. Without it the drawing is shown, or else a labelled stand-in. */
    assetId: id.optional(),
    /** Made of shapes, by AI. Shown when there is no picture. */
    drawing: drawingSchema.optional(),
    /** Compared with an adult, who is 1. */
    height: z.number().min(0.02).max(20),
    /** Width compared with height, for the stand-in. */
    ratio: z.number().min(0.1).max(10),
    /** How AI should make its picture. Left out, the studio decides from the description. */
    art: z.enum(['drawn', 'painted']).optional(),
    /** Why its cut-out may look wrong, until someone has looked at it. */
    rough: z.string().max(300).optional(),
    view: thingView, why, earlier, change,
  }),
  z.object({ ...elementBase, kind: z.literal('picture'), assetId: id.optional(), motion: z.enum(PICTURE_MOTIONS), why, earlier, change }),
  z.object({
    ...elementBase,
    kind: z.literal('text'),
    /** The words per language. `source` is what a translation was made from. */
    versions: z.record(z.string(), z.object({ text: z.string().max(300), source: z.string().max(300).optional() })),
    style: z.enum(TEXT_STYLES),
    position: z.enum(TEXT_POSITIONS),
  }),
  z.object({
    ...elementBase,
    kind: z.literal('place'),
    base: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('builtin'), name: z.enum(BACKGROUNDS) }),
      z.object({ kind: z.literal('image'), assetId: id, /** Where the characters' feet go. */ ground }),
      z.object({ kind: z.literal('color'), sky: color, ground: color }),
    ]),
    pieces: z.array(pieceSchema),
    ...sight, earlier, change,
    /** Why its painting may not do, until someone has looked at it. */
    rough: z.string().max(300).optional(),
  }),
]);

/**
 * When a clip begins: `at` seconds into the scene, or, with `line`, `at` seconds
 * from the start or end of that dialogue clip (negative means before it).
 */
const startSchema = z.object({
  at: z.number().min(-3600).max(3600),
  line: id.optional(),
  edge: z.enum(['start', 'end']).optional(),
});

const takeSchema = z.object({
  assetId: id,
  /** What was actually spoken, to notice when the line has been rewritten since. */
  text: z.string().max(2000),
  duration: seconds,
  /** Mouth shape changes, in order, timed from the start of the take. */
  mouth: z.array(z.object({ t: seconds, shape: z.enum(MOUTH_SHAPES) })),
});

const lineVersionSchema = z.object({
  text: z.string().max(2000),
  take: takeSchema.optional(),
  /** For a translation: the words it was made from, to notice when those have changed since. */
  source: z.string().max(2000).optional(),
});

const clipBase = { id, start: startSchema };
const clipSchema = z.discriminatedUnion('type', [
  z.object({
    ...clipBase,
    type: z.literal('dialogue'),
    elementId: id,
    /** The same line per language code. Its length comes from the active language's take. */
    versions: z.record(z.string(), lineVersionSchema),
    /** What the director meant us to see while it is spoken. */
    sees: z.string().max(300).optional(),
  }),
  z.object({
    ...clipBase,
    type: z.literal('action'),
    elementId: id,
    duration: seconds,
    action: z.enum(ACTIONS),
    /** Destination for walkTo. What is left out stays as it was. */
    toX: worldX.optional(),
    toY: lift.optional(),
    toDepth: depth.optional(),
    /** Direction for turn. */
    facing: facing.optional(),
  }),
  z.object({
    ...clipBase,
    type: z.literal('expression'),
    elementId: id,
    duration: seconds,
    expression: z.enum(EXPRESSIONS),
  }),
  z.object({
    ...clipBase,
    type: z.literal('camera'),
    duration: seconds,
    /** Seconds spent moving into this shot; 0 cuts. The shot then holds until the next camera clip. */
    ease: seconds,
    shot: z.enum(SHOTS),
    /** Who or what to follow. Without one the shot frames all the characters, or `x` if given. */
    target: id.optional(),
    x: worldX.optional(),
  }),
  z.object({
    ...clipBase,
    /** When something is in view. Without any, it is there for the whole scene. */
    type: z.literal('show'),
    elementId: id,
    duration: seconds,
    enter: z.enum(EFFECTS),
    exit: z.enum(EFFECTS),
    /** Stays until this line begins, or without one until the scene ends, however long the lines before it take. Left out, it stays for `duration`. */
    until: z.object({ line: id.optional() }).optional(),
  }),
  z.object({
    ...clipBase,
    /** Glides a thing somewhere else. What is left out stays as it was. */
    type: z.literal('move'),
    /** A thing, or with `pieceId` the place that the piece is part of. */
    elementId: id,
    pieceId: id.optional(),
    duration: seconds,
    toX: worldX.optional(),
    toY: lift.optional(),
    toScale: scale.optional(),
  }),
  z.object({
    ...clipBase,
    type: z.literal('sound'),
    duration: seconds,
    assetId: id,
    volume: z.number().min(0).max(2),
  }),
]);

/** An element in a scene, and how it is when the scene starts. */
const placedSchema = z.object({
  elementId: id,
  x: worldX,
  facing,
  /** Height above the ground. People stand on something there. */
  y: lift.optional(),
  /** Only for people: farther away than usual, or below 0 nearer to us. */
  depth: depth.optional(),
  /** Only for things: size compared with the element's own. */
  scale: scale.optional(),
  /** Things and pictures: whether they cover the characters. */
  layer: z.enum(['behind', 'front']).optional(),
});

const sceneSchema = z.object({
  id,
  title: z.string().max(200),
  /** The element that is this scene's background. */
  placeId: id,
  placed: z.array(placedSchema),
  /** What this scene changes about pieces of its place, by piece id. */
  pieces: z.record(z.string(), z.object({ hidden: z.boolean().optional(), x: worldX.optional(), y: lift.optional(), scale: scale.optional() })).optional(),
  clips: z.array(clipSchema),
  /** Seconds, or null to end shortly after the last clip. */
  duration: z.number().min(0.5).max(600).nullable(),
  transition: z.enum(['cut', 'fade']),
});

const languageSchema = z.string().regex(/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/);

/** Something true that a script may use. */
const factSchema = z.object({
  id,
  text: z.string().max(600),
  from: z.enum(['notes', 'web', 'you']),
  /** The page that says so. */
  source: z.object({ url: z.string().max(2000).regex(/^https?:\/\//i), title: z.string().max(300) }).optional(),
  /** Whether the writer gets it. */
  use: z.boolean(),
});
const factIds = z.array(id).optional();

/** Something to see besides the people, before it is staged. It keeps its id as an element of the cartoon. */
const scriptItemSchema = z.object({
  id,
  kind: z.enum(['thing', 'picture', 'text']),
  /** For words on screen, the words. */
  name: z.string().max(300),
  about: z.string().max(1000),
  /** Things: compared with an adult, who is 1. */
  height: z.number().min(0.02).max(20).optional(),
  /** Words: how they look. */
  style: z.enum(TEXT_STYLES).optional(),
  /** Scenes of the script it belongs in. */
  scenes: z.array(id),
  facts: factIds,
  view: thingView, why,
});

/** A place in the script, and what it would take to build it from things. */
const scriptPlaceSchema = z.object({
  id,
  name: z.string().max(80),
  about: z.string().max(1000),
  /** One painting, or a painting with separate things standing in it. */
  way: z.enum(['picture', 'pieces']),
  /** Why that way was suggested. */
  why: z.string().max(300),
  pieces: z.array(z.object({ id, name: z.string().max(80), about: z.string().max(1000), height: z.number().min(0.02).max(20), view: thingView })),
  ...sight,
});

export const LIBRARY_WAYS = ['use', 'extend', 'new'] as const;

/** What was said and by whom, before it is staged. Line and scene ids carry over to the finished scenes. */
const scriptSchema = z.object({
  title: z.string().max(80),
  telling: z.enum(TELLINGS).optional(),
  narrator: z.object({ id, name: z.string().max(80), about: z.string().max(500), sounds }).optional(),
  /** Missing on scripts from before things were part of them. */
  items: z.array(scriptItemSchema).optional(),
  places: z.array(scriptPlaceSchema).optional(),
  characters: z.array(z.object({ id, name: z.string().max(80), about: z.string().max(500), look: lookSchema, wears, sounds })),
  /** What the idea asks to see, with what shows it in the script, if anything does. */
  asked: z.array(z.object({ what: z.string().max(120), by: id.optional() })).max(20).optional(),
  /**
   * What of it could come from the library, as whoever wrote it suggested and the user decided: the item as it is, the item
   * with something changed, or something new after all. The copy is an element with the same id. What is not listed is new.
   */
  library: z.array(z.object({ for: id, item: z.string().min(1).max(100), way: z.enum(LIBRARY_WAYS), why: z.string().max(300).optional() })).max(200).optional(),
  scenes: z.array(z.object({
    id,
    title: z.string().max(200),
    /** What the place looks like. With `placeId`, the same as that place's own description. */
    place: z.string().max(1000),
    placeId: id.optional(),
    lines: z.array(z.object({ id, elementId: id, text: z.string().max(2000), facts: factIds })),
  })),
});

/** How far a cartoon made from an idea has come. The idea itself is the project's `brief`. */
const storySchema = z.object({
  step: z.enum(['idea', 'facts', 'script', 'models', 'storyboard', 'voices', 'done']),
  tone: z.string().max(200),
  seconds: z.number().min(5).max(300),
  /** How to tell it. Left out, the writer decides. */
  telling: z.enum(TELLINGS).optional(),
  /** Whether it is about something real, so that facts come before the script. Left out, the studio goes by the idea. */
  real: z.boolean().optional(),
  facts: z.object({ notes: z.string().max(20_000), list: z.array(factSchema).max(100) }).optional(),
  script: scriptSchema.nullable(),
});

export const LIBRARY_KINDS = ['character', 'thing', 'place', 'picture', 'guide'] as const;

export const projectSchema = z.object({
  version: z.literal(SCHEMA_VERSION),
  id: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/).max(80),
  /** Goes up by one on every save, so two open windows cannot silently overwrite each other. */
  revision: z.number().int().min(0),
  name: z.string().min(1).max(80),
  shape: z.enum(SHAPE_KEYS),
  resolution: z.union([z.literal(720), z.literal(1080), z.literal(2160)]),
  languages: z.array(languageSchema).min(1),
  activeLanguage: languageSchema,
  brief: z.string().max(5000),
  /** Shared description of the art style, used when pictures are generated. */
  style: z.string().max(2000),
  guide: guideSchema.optional(),
  /** Where in the library the guide and the style are from. */
  guideFrom: from,
  /** Only for what is in the library: the element it is about, unless that is an art guide, and what it was made from. */
  item: z.object({ kind: z.enum(LIBRARY_KINDS), elementId: id.optional(), origin: z.object({ id: z.string().max(100), name: z.string().max(80) }).optional() }).optional(),
  elements: z.array(elementSchema),
  scenes: z.array(sceneSchema).min(1),
  assets: z.array(assetSchema),
  music: z.object({ assetId: id, volume: z.number().min(0).max(1) }).nullable(),
  /** Missing on cartoons from before there were captions, which have none. */
  captions: z.enum(CAPTION_LOOKS).optional(),
  /** Voices are brought to one loudness, and music makes room for them. Missing on cartoons from before that. */
  evenSound: z.boolean().optional(),
  /** The model chosen for each job. A job left out has not been given one. */
  ai: z.partialRecord(z.enum(AI_JOBS), aiChoiceSchema).optional(),
  /** Missing on cartoons from when models were shared by all of them; those take over the shared ones when opened. */
  ownModels: z.literal(true).optional(),
  /** Only for cartoons started from an idea. */
  story: storySchema.optional(),
  /** What AI requests cost before the studio kept one record of them for all cartoons. Still counted, but no longer added to. */
  spending: z.array(z.object({ at: z.string(), job: z.string(), model: z.string(), usd: z.number().nullable() })),
  /** Adds the beeps and flashes the export check measures. */
  syncTest: z.boolean().optional(),
});

export type Project = z.infer<typeof projectSchema>;
export type Scene = z.infer<typeof sceneSchema>;
export type Clip = z.infer<typeof clipSchema>;
export type ClipOf<T extends Clip['type']> = Extract<Clip, { type: T }>;
export type Element = z.infer<typeof elementSchema>;
export type ElementKind = Element['kind'];
export type ElementOf<K extends ElementKind> = Extract<Element, { kind: K }>;
export type Character = ElementOf<'character'>;
/** Elements that can say lines. */
export type Speaker = ElementOf<'character' | 'narrator'>;
export type PlaceElement = ElementOf<'place'>;
export type Piece = PlaceElement['pieces'][number];
export type Placed = Scene['placed'][number];
export type Look = z.infer<typeof lookSchema>;
export type Asset = z.infer<typeof assetSchema>;
export type MouthShape = (typeof MOUTH_SHAPES)[number];
export type Expression = (typeof EXPRESSIONS)[number];
export type Facing = (typeof FACINGS)[number];
export type Sounds = NonNullable<z.infer<typeof sounds>>;
export type CaptionLook = (typeof CAPTION_LOOKS)[number];
export type Shot = (typeof SHOTS)[number];
export type Effect = (typeof EFFECTS)[number];
export type Script = z.infer<typeof scriptSchema>;
export type ScriptMark = NonNullable<Script['library']>[number];
export type Story = z.infer<typeof storySchema>;
export type Telling = (typeof TELLINGS)[number];
export type Fact = z.infer<typeof factSchema>;
export type ScriptItem = z.infer<typeof scriptItemSchema>;
export type ScriptPlace = z.infer<typeof scriptPlaceSchema>;
export type Art = NonNullable<ElementOf<'thing'>['art']>;
export type AiJob = (typeof AI_JOBS)[number];
export type AiChoice = z.infer<typeof aiChoiceSchema>;
export type BackgroundName = (typeof BACKGROUNDS)[number];
