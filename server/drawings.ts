/** What the Shape artist is asked, and how the drawings are checked. */
import type { z } from 'zod';
import { type DrawingsReply, drawingsReply, type StoryInput } from '../src/ai/replies.ts';
import { THING_VIEW_WORDS } from '../src/document/views.ts';
import {
  changedDrawing, type Checked, drawingReply, MAX_COLORS, MAX_SHAPES, newDrawing, plainDrawing, redrawingReply, type DrawingReply, type RedrawingReply,
} from '../src/document/drawing.ts';
import {
  changedPart, type CheckedPart, type FrontReply, frontReply, newPart, type Part, PART_LIMITS, PART_SPACE, type PartReply, partReply, type PartSlot, type RepartReply, repartReply, withFront,
} from '../src/document/parts.ts';
import { BODY, BODY_WIDTH, BROW_Y, EAR, EYE_Y, EYES, FRONT, MOUTH, SHOULDER } from '../src/elements/body.ts';
import { type Ask, INPUT_MARK } from './ask.ts';

const RULES = (space: string, outlines: string) => `You draw for a 2D cartoon with simple shapes. The style is flat and colourful, with bold dark outlines.

How a drawing works:
- Shapes are painted in order, from back to front. x goes right and y goes down, as in SVG. ${space}
- A path takes SVG path data in "d": M L H V C S Q T A Z. All other shapes take "numbers". There are no transforms, gradients, text or see-through colours.
- In a path, an outline inside another one is a hole.
- Give every shape an "id" that says what it is, such as "left-wheel" or "window-front". No id is used twice.
- "fill" and "stroke" are names from "colors", so that one part can be recoloured in one place. Name colours after the part, such as "body", "glass" or "trim", not after how they look. Use at most ${MAX_COLORS}, and usually 3 to 8. Always have "outline", which is #2b2233 unless something else is asked for.
- Outlines are ${outlines} wide in that space. Small details can use thinner ones, or none.`;
const THING = RULES('Use a space of about 1000 by 1000.', '10 to 14');

const CHANGING = `- Answer only with what is different. Everything you do not mention stays exactly as it is, so leave it out.
- "set" has shapes that are new or change, each written out in full. A changed shape keeps its id. "remove" has ids of shapes to take away.
- "colors" has only colours that are new or change. To recolour a part, change its colour there and leave its shapes alone.
- Keep the same space and size. Put new parts where they belong on the drawing.
- Do what is asked and nothing more.`;

/** Turns what is wrong with a drawing into something the model can put right. */
const checked = <T>(schema: z.ZodType<T>, check: (reply: T) => Checked | CheckedPart): z.ZodType<T> => (schema as z.ZodType<T> & { superRefine: any })
  .superRefine((reply: T, context: z.RefinementCtx) => {
    const result = check(reply);
    if ('problems' in result) for (const { path, message } of result.problems) context.addIssue({ code: 'custom', path, message });
  });

const GOOD = `What makes a good one:
- One complete thing, seen as "view" says, unless the description says otherwise. Nothing around it: no ground, shadow, background or people.
- Easy to recognise when it is small. Start with a strong overall outline, then add the few details that make it what it is.
- Usually 10 to 40 shapes, and never more than ${MAX_SHAPES}. Parts that touch should overlap a little, so that no gaps show.
- Its lowest part is what it stands on.
- "where", "beside", "size" and "why" say what it is for, so that it belongs there. Draw none of that itself.`;
const GUIDE = `- "guide" is what all pictures of this cartoon have in common. Keep to its place and time, and take colours from it wherever they fit, with exactly those values.`;

type ToDraw = StoryInput['drawings']['things'][number];
const plainThing = ({ name, about, view, where, beside, size, why }: ToDraw) =>
  ({ name, description: about, view: THING_VIEW_WORDS[view], ...(where ? { where } : {}), ...(beside?.length ? { beside } : {}), ...(size ? { size } : {}), ...(why ? { why } : {}) });
const shared = ({ style, guide }: Pick<StoryInput['drawing'], 'style' | 'guide'>) => ({ style, ...(guide ? { guide } : {}) });

export const askDrawing = (wanted: StoryInput['drawing']): Ask<DrawingReply> => ({
  system: `${THING}

${GOOD}
${GUIDE}`,
  prompt: `Draw this thing.${INPUT_MARK}${JSON.stringify({ ...plainThing(wanted), ...shared(wanted) })}`,
  schema: checked(drawingReply, newDrawing),
});

export const askDrawings = (wanted: StoryInput['drawings']): Ask<DrawingsReply> => ({
  system: `${THING}

${GOOD}
${GUIDE}

You draw several things that will be seen together:
- Answer with one drawing for each of them. Give every one the same care and detail as if it were the only one.
- Each has a space, colours and ids of its own. Where two of them have the same material or colour, use exactly the same value, and outlines of the same width.
- Every drawing fills its own space. How large the things are compared with each other is settled elsewhere.`,
  prompt: `Draw these ${wanted.things.length} things.${INPUT_MARK}${JSON.stringify({ things: wanted.things.map(plainThing), ...shared(wanted) })}`,
  // Each drawing is checked where it is used. Asking for all again because of one would cost more than that one.
  schema: drawingsReply,
});

export const askRedrawing = ({ change, drawing, ...wanted }: StoryInput['redrawing']): Ask<RedrawingReply> => ({
  system: `${THING}

You are changing a drawing that someone already likes:
${CHANGING}
${GUIDE}`,
  prompt: `Change the drawing as asked.${INPUT_MARK}${JSON.stringify({ change, ...plainThing(wanted), ...shared(wanted), drawing: plainDrawing(drawing) })}`,
  schema: checked(redrawingReply, (reply) => changedDrawing(drawing, reply)),
});

// --- Hair, hats and tops -----------------------------------------------------

const onHead = (v: number, from = 0) => Math.round((v - from) / PART_SPACE.hair.scale);
const [nearEye, farEye] = EYES.map((x) => onHead(x));
const HEAD = `The head is a circle around 0,0 with a radius of 100, seen from the side and turned a little towards us, facing right. The eyes are at ${nearEye},${onHead(EYE_Y, PART_SPACE.hair.y)} and ${farEye},${onHead(EYE_Y, PART_SPACE.hair.y)}, the brows at y ${onHead(BROW_Y, PART_SPACE.hair.y)}, the mouth at ${onHead(MOUTH.x)},${onHead(MOUTH.y, PART_SPACE.hair.y)}, and the ear at ${onHead(EAR.x)},${onHead(EAR.y, PART_SPACE.hair.y)} with a radius of ${onHead(EAR.r)}. The shoulders begin at about y 135 and go from -75 to 75.`;
const onBody = (v: number) => Math.round((v - BODY.top) / PART_SPACE.top.scale);
const half = BODY_WIDTH.average / 2;
const across = (v: number) => Math.round(v / PART_SPACE.top.scale);
const within = (slot: PartSlot) => { const { left, right, top, bottom } = PART_LIMITS[slot]; return `Stay within ${left} to ${right} across and ${top} to ${bottom} down.`; };

const EVEN = 'It is usually the same on both sides, unless the description says otherwise.';
const FRONT_HEAD = `The head is the same circle around 0,0, now looking straight at us: the eyes at ${onHead(FRONT.eyes[0])} and ${onHead(FRONT.eyes[1])}, the mouth in the middle at 0,${onHead(FRONT.mouth.y, PART_SPACE.hair.y)}, and an ear at each side, at ${onHead(-FRONT.ear.x)} and ${onHead(FRONT.ear.x)}. Heights are as from the side. ${EVEN}`;

const PARTS: Record<PartSlot, { what: string; rules: string; front: string }> = {
  hair: {
    what: 'the hair of a cartoon character',
    rules: `${RULES(HEAD, '7 to 9')}
- ${within('hair')}

How hair is worn:
- The head, face, ear and body are already there. Draw only hair, and never a face or a head. The hair turns with the head.
- Shapes are painted over the head, except those named in "behind", which go behind it: hair that hangs down the back, a bun, a plait or a ponytail. Those are at the left, because the face looks right.
- Hair over the head goes 5 to 15 past its edge, so that no bald rim shows. Keep the face free: right of x -45, nothing in front goes below y -35, except a strand if it is asked for. The ear is painted on top of the hair.
- The main colour is called "hair". It follows the character's own hair colour. A darker or lighter shade for locks may have another name.
- Usually 3 to 15 shapes. "hides" and "sleeves" are null.`,
    front: `${FRONT_HEAD}
- Long hair behind the head now shows on both sides of the neck. A bun or a ponytail high at the back shows above the head, and a low one is hidden, or comes forward over a shoulder.
- Keep the face free: between x -70 and 70 nothing in front goes below y -35. "hides" is null.`,
  },
  hat: {
    what: 'what a cartoon character wears on the head, such as a hat, a crown, a helmet or a headscarf',
    rules: `${RULES(HEAD, '7 to 9')}
- ${within('hat')}

How it is worn:
- The head, face, hair and body are already there. Draw only what is worn, never a face or hair. It turns with the head.
- It is painted over everything on the head, except shapes named in "behind", which go behind it, such as the far side of a brim or cloth that hangs down the back.
- It must sit on the head and not float: its lower edge is usually at about y -50, and it goes a little past the head on both sides. Leave the eyes free, and do not go below y -25 in front of the face.
- "hides" says where the hair is covered: the y of the lower edge at x -100 and at x 100. Hair above it disappears, so the hat has to cover the head down to there. Use null for something open, such as a crown, a headband or a flower.
- Usually 3 to 15 shapes. "sleeves" is null.`,
    front: `${FRONT_HEAD}
- Its lower edge is at the same height as from the side. Leave the eyes free, and do not go below y -25 between x -70 and 70.
- "behind" and "hides" are for this view, as from the side.`,
  },
  top: {
    what: 'the clothes on the upper body of a cartoon character',
    rules: `${RULES(`The body is a rounded block from ${across(-half)} to ${across(half)} across and from 0 at the shoulders to ${onBody(BODY.top + BODY.height)} at the bottom, with corners of ${across(BODY.corner)}, seen from the side and turned a little towards us, facing right. The neck comes in at the top, from -28 to 28. The arms hang from ${across(-half + SHOULDER.near)},${onBody(SHOULDER.y)}, in front of the body, and ${across(half - SHOULDER.far)},${onBody(SHOULDER.y)}, behind it. The legs begin at y ${onBody(0)}.`, '9 to 11')}
- ${within('top')}

How it is worn:
- The body, head, arms and legs are already there. Draw only the clothes on the body: no arms, sleeves, hands, neck or skin. The body leans with them.
- Under the clothes the body has the colour of the skin. Where there are clothes they go 4 past its edge, so that no rim of skin shows, and they reach down to at least y 356. Leave skin free only on purpose, such as a neckline or a bare shoulder.
- A tunic or coat can go down to y 440. It hides the top of the legs, which swing when the character walks, so it gets wider towards the bottom, up to 130 on each side. No skirts, dresses or robes that would have to follow the legs.
- "sleeves" says what the arms wear: "none", "short" for the upper arm, or "long" down to the hand, and the name of their colour. The studio draws them.
- It is made wider or narrower for other builds, so keep it simple at the sides. The near arm hides the middle of the left half.
- The main colour is called "top". It follows the character's own colour for that.
- Usually 3 to 15 shapes. "behind" is empty and "hides" is null.`,
    front: `The body is the same block in the same place, now facing us. The neck comes in at the top, in the middle, and an arm hangs at each side, from ${across(-half + 6)} and ${across(half - 6)}, in front of the body. ${EVEN}
- What was towards the right edge from the side is now in the middle, such as buttons, a collar or the opening of a coat. It reaches as far down as from the side.
- "behind" is empty and "hides" is null.`,
  },
};

const BOTH = (slot: PartSlot) => `

Everyone turns to look at us now and then, so it is drawn twice: first from the side, and then in "front" seen straight from the front.
- It is one and the same thing: the same colours, materials, length and details, each where it is from there. All colours are in the one list of "colors".
- ${PARTS[slot].front}`;
const plainFront = ({ drawing, behind, hides }: NonNullable<Part['front']>) => ({ shapes: plainDrawing(drawing).shapes, behind: behind ?? [], hides: hides ?? null });

export const askPart = ({ slot, ...wanted }: StoryInput['part']): Ask<PartReply> => ({
  system: `You draw ${PARTS[slot].what}. ${PARTS[slot].rules}${BOTH(slot)}
${GUIDE}`,
  prompt: `Draw it for this character.${INPUT_MARK}${JSON.stringify({ slot, ...wanted })}`,
  schema: checked(partReply, (reply) => newPart(slot, wanted.words, reply)),
});

export const askFront = ({ slot, part, ...wanted }: StoryInput['front']): Ask<FrontReply> => ({
  system: `You draw ${PARTS[slot].what}. ${PARTS[slot].rules}

Someone already has it as seen from the side, and likes it. Draw the same thing seen straight from the front, so that they can turn to us:
- It is one and the same thing: the same materials, length and details, each where it is from there. Use the colours it has by their names. "colors" is only for new ones, and usually empty.
- ${PARTS[slot].front}
${GUIDE}`,
  prompt: `Draw it from the front.${INPUT_MARK}${JSON.stringify({ slot, ...wanted, drawing: plainDrawing(part.drawing), behind: part.behind ?? [], hides: part.hides ?? null, sleeves: part.sleeves ?? null })}`,
  schema: checked(frontReply, (reply) => withFront(slot, part, reply)),
});

export const askRepart = ({ slot, change, part, ...wanted }: StoryInput['repart']): Ask<RepartReply> => ({
  system: `You draw ${PARTS[slot].what}. ${PARTS[slot].rules}${part.front ? BOTH(slot) : ''}

You are changing one that someone already likes:
${CHANGING}
- ${part.front ? 'Make the same change in "front", the view from the front. Colours are shared, so changing one there is not needed.' : '"front" is null.'}
${GUIDE}`,
  prompt: `Change it as asked.${INPUT_MARK}${JSON.stringify({ slot, change, ...wanted, drawing: plainDrawing(part.drawing), behind: part.behind ?? [], hides: part.hides ?? null, sleeves: part.sleeves ?? null, ...(part.front ? { front: plainFront(part.front) } : {}) })}`,
  schema: checked(repartReply, (reply) => changedPart(slot, part, reply)),
});
