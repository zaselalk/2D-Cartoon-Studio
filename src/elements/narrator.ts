import type { Kind } from './types.ts';

/** A voice that belongs to nobody in the picture. */
export const narrator: Kind<'narrator'> = {
  label: 'Narrator', icon: 'narrator', can: { speak: true }, staged: false,
  told: 'A narrator: a voice heard over whatever is shown. Nobody ever sees them, so they cannot act, react or be filmed.',
};
