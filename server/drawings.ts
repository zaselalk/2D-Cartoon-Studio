/** What the Shape artist is asked, and how the drawings are checked. */
import type { z } from 'zod';
import type { StoryInput } from '../src/ai/replies.ts';
import {
  changedDrawing, type Checked, drawingReply, MAX_COLORS, MAX_SHAPES, newDrawing, plainDrawing, redrawingReply, type DrawingReply, type RedrawingReply,
} from '../src/document/drawing.ts';
import { type Ask, INPUT_MARK } from './ask.ts';

const RULES = `You draw things for a 2D cartoon out of simple shapes. The style is flat and colourful, with bold dark outlines.

How a drawing works:
- Shapes are painted in order, from back to front. x goes right and y goes down, as in SVG. Use a space of about 1000 by 1000.
- A path takes SVG path data in "d": M L H V C S Q T A Z. All other shapes take "numbers". There are no transforms, gradients, text or see-through colours.
- In a path, an outline inside another one is a hole.
- Give every shape an "id" that says what it is, such as "left-wheel" or "window-front". No id is used twice.
- "fill" and "stroke" are names from "colors", so that one part can be recoloured in one place. Name colours after the part, such as "body", "glass" or "trim", not after how they look. Use at most ${MAX_COLORS}, and usually 3 to 8. Always have "outline", which is #2b2233 unless something else is asked for.
- Outlines are 10 to 14 wide in that space. Small details can use thinner ones, or none.`;

/** Turns what is wrong with a drawing into something the model can put right. */
const checked = <T>(schema: z.ZodType<T>, check: (reply: T) => Checked): z.ZodType<T> => (schema as z.ZodType<T> & { superRefine: any })
  .superRefine((reply: T, context: z.RefinementCtx) => {
    const result = check(reply);
    if ('problems' in result) for (const { path, message } of result.problems) context.addIssue({ code: 'custom', path, message });
  });

export const askDrawing = ({ name, about, style }: StoryInput['drawing']): Ask<DrawingReply> => ({
  system: `${RULES}

What makes a good one:
- One complete thing, seen from the side and facing right if it has a front, unless the description says otherwise. Nothing around it: no ground, shadow, background or people.
- Easy to recognise when it is small. Start with a strong overall outline, then add the few details that make it what it is.
- Usually 10 to 40 shapes, and never more than ${MAX_SHAPES}. Parts that touch should overlap a little, so that no gaps show.
- Its lowest part is what it stands on.`,
  prompt: `Draw this thing.${INPUT_MARK}${JSON.stringify({ name, description: about, style })}`,
  schema: checked(drawingReply, newDrawing),
});

export const askRedrawing = ({ name, about, style, change, drawing }: StoryInput['redrawing']): Ask<RedrawingReply> => ({
  system: `${RULES}

You are changing a drawing that someone already likes:
- Answer only with what is different. Everything you do not mention stays exactly as it is, so leave it out.
- "set" has shapes that are new or change, each written out in full. A changed shape keeps its id. "remove" has ids of shapes to take away.
- "colors" has only colours that are new or change. To recolour a part, change its colour there and leave its shapes alone.
- Keep the same space and size. Put new parts where they belong on the drawing.
- Do what is asked and nothing more.`,
  prompt: `Change the drawing as asked.${INPUT_MARK}${JSON.stringify({ change, name, description: about, style, drawing: plainDrawing(drawing) })}`,
  schema: checked(redrawingReply, (reply) => changedDrawing(drawing, reply)),
});
