import type { Kind } from './types';

/** A voice that belongs to nobody in the picture. */
export const narrator: Kind<'narrator'> = { label: 'Narrator', icon: 'narrator', can: { speak: true }, staged: false };
