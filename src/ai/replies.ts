/**
 * The forms AI fills in, and what it is told to fill them from. They stay simple,
 * because not every service can hold a model to limits and patterns: `storyboard.ts`
 * turns whatever fits these into a valid project.
 */
import { z } from 'zod';
import { drawingSchema, type DrawingReply, type RedrawingReply } from '../document/drawing.ts';
import { ACTIONS, BACKGROUNDS, BUILDS, EXPRESSIONS, HAIR_STYLES, SHOTS } from '../document/schema.ts';

export const PLACES = ['off left', 'far left', 'left', 'center', 'right', 'far right', 'off right'] as const;
export type Place = (typeof PLACES)[number];

const text = z.string().trim().min(1);
const color = z.string().describe('Hex colour such as #e8543f');
const facing = z.enum(['left', 'right']);

export const scriptReply = z.object({
  title: text,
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
  })).min(1),
  scenes: z.array(z.object({
    title: text,
    place: text.describe('What the place looks like, without people, for a background painter'),
    lines: z.array(z.object({ character: text.describe('A name from characters'), text })),
  })).min(1),
});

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
      shotOn: z.string().nullable().describe('Who a medium or close shot looks at'),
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
  })).min(1),
});

export const sceneReply = z.object({
  title: text,
  transition: z.enum(['cut', 'fade']),
  cast: z.array(z.object({ character: text, x: z.number(), facing })),
  clips: z.array(z.object({
    id: z.string().describe('Keep the id of a clip that stays; give new clips a new one'),
    type: z.enum(['dialogue', 'action', 'expression', 'camera']),
    character: z.string().nullable().describe('Who speaks or acts, or who the camera follows'),
    text: z.string().nullable().describe('Words of a dialogue clip'),
    action: z.enum(ACTIONS).nullable(),
    toX: z.number().nullable().describe('Only for walkTo'),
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

export type ScriptReply = z.infer<typeof scriptReply>;
export type StoryboardReply = z.infer<typeof storyboardReply>;
export type SceneReply = z.infer<typeof sceneReply>;
export type TranslationReply = z.infer<typeof translationReply>;

const short = z.string().max(2000);
const shape = z.enum(['vertical', 'widescreen', 'square']);
const plainScript = z.object({
  characters: z.array(z.object({ name: short, about: short })),
  scenes: z.array(z.object({ title: short, place: short, lines: z.array(z.object({ character: short, text: short })) })),
});

/** What the page sends for each kind of story work. */
const drawn = z.object({ name: short, about: z.string().max(4000), style: short });

export const storyInputs = {
  script: z.object({
    topic: z.string().trim().min(1, 'Describe your idea first.').max(5000), tone: short, seconds: z.number().min(5).max(300), language: short, shape,
    /** The present script and what to change about it, when it is being rewritten. */
    current: plainScript.nullable(), note: short,
  }),
  storyboard: plainScript.extend({ shape, note: short }),
  scene: z.object({ shape, language: short, instruction: z.string().trim().min(1, 'Say what to change.').max(2000), characters: z.array(short), scene: sceneReply }),
  translation: z.object({ from: short, to: short, lines: z.array(z.object({ id: short, character: short, text: short })).min(1) }),
  drawing: drawn,
  redrawing: drawn.extend({ change: z.string().trim().min(1, 'Say what to change.').max(2000), drawing: drawingSchema }),
};
export type StoryTask = keyof typeof storyInputs;
export const STORY_TASKS = Object.keys(storyInputs) as [StoryTask, ...StoryTask[]];
export type StoryInput = { [T in StoryTask]: z.infer<(typeof storyInputs)[T]> };
export interface StoryReply {
  script: ScriptReply;
  storyboard: StoryboardReply;
  scene: SceneReply;
  translation: TranslationReply;
  drawing: DrawingReply;
  redrawing: RedrawingReply;
}
