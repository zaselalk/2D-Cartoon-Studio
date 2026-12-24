/** From where places and things are seen, in the words an artist gets. */
import type { PlaceView, ThingView } from './schema.ts';

/** How a place is looked at. All of them leave room to stand, which `groundLine` asks for. */
export const PLACE_VIEW_WORDS: Record<PlaceView, string> = {
  level: 'Seen straight on from eye level.',
  low: 'Seen from low down, looking up, so that what stands there towers over us.',
  far: 'Seen from far away, so that all of it fits in the picture with wide land around it.',
  high: 'Seen from high up, as if we stood on a ledge: behind the ledge the view goes far down and away.',
  inside: 'Seen from inside, looking straight at the back wall.',
};
export const THING_VIEW_WORDS: Record<ThingView, string> = {
  side: 'seen from the side at eye level, facing right if it has a front',
  front: 'seen straight from the front at eye level',
  corner: 'seen from the front and a little from the side, so that two of its sides show',
};
