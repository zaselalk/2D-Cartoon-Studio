/** What the Writer, Director, Translator and Shape artist are asked, and how their answers are checked. */
import { z } from 'zod';
import {
  sceneReply, scriptReply, STORY_TASKS, storyboardReply, storyInputs, translationReply, type StoryInput, type StoryReply, type StoryTask,
} from '../src/ai/replies.ts';
import type { Price } from '../src/ai/types.ts';
import { aiChoiceSchema, type AiJob } from '../src/document/schema.ts';
import type { Ai, Purpose } from './ai.ts';
import { type Ask, INPUT_MARK } from './ask.ts';
import { askDrawing, askRedrawing } from './drawings.ts';
import { HttpError } from './errors.ts';

const STAGE = `The cartoon is made with simple 2D puppets seen from the side, standing on flat ground.
All they can do: walk, turn round, wave, point, nod, shake their head, jump, cheer, and think with a hand on the chin.
Their faces can be neutral, happy, sad, angry, surprised or worried. Mouths move by themselves while they speak.
They cannot hold or touch things, sit, lie down, fight, or change clothes. There are no props, animals, vehicles or on-screen text.
Camera shots are wide (everyone), medium (one person from the hips up) and close (one face).`;

const WORDS_PER_SECOND = 2.2;

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

const asks: { [T in StoryTask]: (input: StoryInput[T]) => Ask<StoryReply[T]> } = {
  drawing: askDrawing,
  redrawing: askRedrawing,

  script: ({ topic, tone, seconds, language, shape, current, note }) => ({
    system: `You write scripts for very short cartoons that people watch on their phones.

${STAGE}

Write a script that works within those limits:
- Everything is told through spoken lines. There is no narrator; every line belongs to a character who is there.
- The first line must make people want to keep watching. End with a twist, a joke or a warm moment.
- Lines are short and sound like speech: at most 15 words each. No stage directions, emojis or sound effects in them.
- Use two or three characters, never more than four. Give them clearly different looks and ways of talking.
- Each scene is one place. Prefer few scenes, and use a place again with exactly the same description when the story returns there.
- Write the lines in the language asked for. Write the descriptions of people and places in English.`,
    prompt: `${current ? 'Rewrite this script as the note asks, keeping what the note does not mention.' : 'Write a script for this idea.'}
It should take about ${seconds} seconds, which is about ${Math.round(seconds * WORDS_PER_SECOND)} spoken words in total, in ${Math.max(1, Math.round(seconds / 20))} to ${Math.max(2, Math.round(seconds / 10))} scenes.${INPUT_MARK}${JSON.stringify({ topic, tone, language, shape, ...(current ? { note, current } : {}) })}`,
    schema: scriptReply.superRefine((reply, context) => {
      const known = (name: string) => reply.characters.some((c) => same(c.name, name));
      reply.scenes.forEach((scene, s) => scene.lines.forEach((line, l) => {
        if (!known(line.character)) context.addIssue({ code: 'custom', path: ['scenes', s, 'lines', l, 'character'], message: `"${line.character}" is not in characters` });
      }));
      if (!reply.scenes.some((s) => s.lines.length)) context.addIssue({ code: 'custom', path: ['scenes'], message: 'There are no lines' });
    }),
  }),

  storyboard: ({ shape, note, characters, scenes }) => ({
    system: `You direct very short cartoons: you decide where people stand, what they do, how they look, and what the camera shows.

${STAGE}

How to stage a scene:
- Answer with one scene for each scene of the script, in the same order. Do not change or leave out any line.
- "cast" is where people are when the scene starts, from "far left" to "far right". People face each other when they talk. Someone who arrives later starts "off left" or "off right" and gets a walkTo action.
- Put at least one place between two people. ${shape === 'vertical' ? 'The picture is tall and narrow, so two or three people fill it.' : 'The picture has room, so use its width.'}
- Lines are spoken one after another. "pause" is usually 0.2 to 0.6, longer before a punchline. If someone walks in first, let the first line wait for them.
- Actions belong to a line and usually last 1 to 2 seconds. One or two per line are enough, and they should mean something.
- Give listeners a reaction when a line would affect them.
- Start each scene wide so people see where they are, then use medium and close shots for the lines that matter. Change shots often enough to hold attention, about every line or two.
- Use "fade" only when time or place changes a lot. Otherwise "cut".`,
    prompt: `Stage this script.${note ? ` Also: ${note}` : ''}${INPUT_MARK}${JSON.stringify({ shape, characters, scenes: scenes.map((s) => ({ ...s, lines: s.lines.map((l, i) => ({ line: i + 1, ...l })) })) })}`,
    schema: storyboardReply.superRefine((reply, context) => {
      if (reply.scenes.length !== scenes.length) {
        context.addIssue({ code: 'custom', path: ['scenes'], message: `There must be exactly ${scenes.length} scenes, but there are ${reply.scenes.length}` });
      }
    }),
  }),

  scene: ({ shape, language, instruction, characters, scene }) => ({
    system: `You edit one scene of a short cartoon. The scene is a list of clips on a timeline.

${STAGE}

Rules:
- Change only what the instruction asks for. Return the whole scene, with every clip that stays exactly as it was, including its id.
- Dialogue clips last as long as they take to say, so later clips should be anchored to a line rather than placed at a fixed time.
- A clip with an "anchor" starts "at" seconds after the "start" or "end" of that dialogue clip. Without one, "at" counts from the start of the scene.
- One person cannot say two lines at once.
- "x" and "toX" are places on the ground. ${shape === 'widescreen' ? 'From 100 to 1820 is in view' : shape === 'square' ? 'From 570 to 1350 is in view' : 'From 660 to 1260 is in view'}, 960 is the middle, and people need about 200 between them.
- A camera shot holds until the next camera clip.
- Only use the characters listed. New or changed lines are in the language given.`,
    prompt: `Change the scene as the instruction says.${INPUT_MARK}${JSON.stringify({ instruction, language, characters, scene })}`,
    schema: sceneReply.superRefine((reply, context) => {
      reply.clips.forEach((clip, i) => {
        const missing = clip.type === 'dialogue' ? !clip.text?.trim() && 'text' : clip.type === 'action' ? !clip.action && 'action'
          : clip.type === 'expression' ? !clip.expression && 'expression' : !clip.shot && 'shot';
        if (missing) context.addIssue({ code: 'custom', path: ['clips', i, missing], message: `A ${clip.type} clip needs this` });
        const who = clip.type === 'camera' ? null : clip.character ?? '';
        if (who !== null && !characters.some((c) => same(c, who))) {
          context.addIssue({ code: 'custom', path: ['clips', i, 'character'], message: `Must be one of: ${characters.join(', ')}` });
        }
      });
    }),
  }),

  translation: ({ from, to, lines }) => ({
    system: `You translate cartoon dialogue from ${from} into ${to} so that it sounds like people talking, not like a translation.
Keep the joke and the character's way of speaking, even if the words must change. Keep each line about as long to say as the original.
Answer with every id you were given, once each, and only the translated words.`,
    prompt: `Translate these lines into ${to}. They are in the order they are spoken.${INPUT_MARK}${JSON.stringify({ to, lines })}`,
    schema: translationReply.superRefine((reply, context) => {
      const missing = lines.filter((l) => !reply.lines.some((r) => r.id === l.id)).map((l) => l.id);
      if (missing.length) context.addIssue({ code: 'custom', path: ['lines'], message: `Missing ids: ${missing.join(', ')}` });
    }),
  }),
};

const JOB_OF: Record<StoryTask, AiJob> = {
  script: 'writer', storyboard: 'director', scene: 'director', translation: 'translator', drawing: 'drawer', redrawing: 'drawer',
};

const bodySchema = z.object({ task: z.enum(STORY_TASKS), choice: aiChoiceSchema, input: z.unknown() });

export async function runStory(ai: Ai, body: unknown, project: Purpose['project'], signal: AbortSignal): Promise<{ value: unknown } & Price> {
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) throw new HttpError(400, parsed.error.issues[0].message);
  const { task, choice } = parsed.data;
  const input = storyInputs[task].safeParse(parsed.data.input);
  if (!input.success) throw new HttpError(400, input.error.issues[0].message);
  const ask = asks[task] as (input: unknown) => Ask<unknown>;
  return ai.structured(choice, { name: task, ...ask(input.data) }, { job: JOB_OF[task], project }, signal);
}
