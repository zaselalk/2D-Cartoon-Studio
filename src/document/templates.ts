import { SCHEMA_VERSION, type Character, type Element, type ElementKind, type Look, type PlaceElement, type Project } from './schema';

export const newId = (): string => crypto.randomUUID().slice(0, 8);

const BASE_LOOK: Look = {
  skin: '#f2b98c',
  hair: '#5a3422',
  hairStyle: 'short',
  top: '#e8543f',
  bottom: '#2f4a7a',
  shoes: '#3a2b2b',
  build: 'average',
  height: 1,
  glasses: false,
  beard: false,
};

export function makeCharacter(name: string, look: Partial<Look> = {}): Character {
  return { id: newId(), kind: 'character', name, look: { ...BASE_LOOK, ...look } };
}

export type ReadyMade = Extract<PlaceElement['base'], { kind: 'builtin' }>['name'];
const READY_MADE: Record<ReadyMade, string> = { street: 'Street, day', night: 'Street, night', room: 'Room' };
export const makePlace = (base: ReadyMade | PlaceElement['base'], name?: string): PlaceElement => ({
  id: newId(), kind: 'place', name: name ?? (typeof base === 'string' ? READY_MADE[base] : 'Place'),
  base: typeof base === 'string' ? { kind: 'builtin', name: base } : base, pieces: [],
});

/** Something new of a kind, ready to be filled in. */
export function makeElement(kind: ElementKind, name: string, language: string): Element {
  const base = { id: newId(), name };
  switch (kind) {
    case 'character': return makeCharacter(name);
    case 'narrator': return { ...base, kind };
    case 'thing': return { ...base, kind, height: 0.5, ratio: 1.2 };
    case 'picture': return { ...base, kind, motion: 'zoomIn' };
    case 'text': return { ...base, kind, versions: { [language]: { text: 'New text' } }, style: 'title', position: 'top' };
    case 'place': return makePlace({ kind: 'color', sky: '#bfe3f5', ground: '#a9c77b' }, name);
  }
}

export interface NewProjectOptions {
  name: string;
  shape: Project['shape'];
  resolution: Project['resolution'];
}

export const UNTITLED = 'Untitled cartoon';
/** What a line says until its words are written. */
export const NEW_LINE = 'New line';

function emptyProject(options: NewProjectOptions): Project {
  const street = makePlace('street');
  const slug = options.name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40).replace(/^-+|-+$/g, '');
  return {
    version: SCHEMA_VERSION,
    id: `${slug || 'cartoon'}-${newId()}`,
    revision: 0,
    ...options,
    languages: ['en'],
    activeLanguage: 'en',
    brief: '',
    style: 'Flat, colourful 2D cartoon with bold dark outlines and simple shapes',
    elements: [street],
    scenes: [{
      id: newId(), title: 'Scene 1', placeId: street.id,
      placed: [], clips: [], duration: 5, transition: 'cut',
    }],
    assets: [],
    music: null,
    ...(options.shape === 'vertical' ? { captions: 'outline' as const } : {}),
    evenSound: true,
    spending: [],
    ownModels: true,
  };
}

const maxAndMia = () => [makeCharacter('Max'), makeCharacter('Mia', {
  skin: '#b97a56', hair: '#2a1a16', hairStyle: 'bun', top: '#f2b632', bottom: '#5b3f8c',
  build: 'slim', height: 0.94, glasses: true,
})];

/** One empty scene with two characters waiting for something to do. */
export function blankProject(options: NewProjectOptions): Project {
  const project = emptyProject(options);
  const [max, mia] = maxAndMia();
  return {
    ...project,
    elements: [max, mia, ...project.elements],
    scenes: [{
      ...project.scenes[0],
      placed: [{ elementId: max.id, x: 840, facing: 'right' }, { elementId: mia.id, x: 1090, facing: 'left' }],
      duration: null,
    }],
  };
}

/** Nothing but a name and a shape, for AI to fill from an idea. */
export const storyProject = (options: NewProjectOptions): Project =>
  ({ ...emptyProject(options), story: { step: 'idea', tone: 'Funny', seconds: 30, script: null } });

/** Two short scenes that use most of what the studio can do, as something to edit from. */
export function starterProject(options: NewProjectOptions): Project {
  const [max, mia] = maxAndMia();
  const street = makePlace('street');
  const room = makePlace('room');
  const line = (id: string, elementId: string, text: string, start: { at: number; line?: string; edge?: 'start' | 'end' }) =>
    ({ id, type: 'dialogue' as const, elementId, start, versions: { en: { text } } });
  return {
    ...emptyProject(options),
    elements: [max, mia, street, room],
    scenes: [
      {
        id: newId(),
        title: 'The meeting',
        placeId: street.id,
        placed: [{ elementId: max.id, x: 560, facing: 'right' }, { elementId: mia.id, x: 1100, facing: 'left' }],
        duration: null,
        transition: 'cut',
        clips: [
          { id: 'walk-in', type: 'action', elementId: max.id, action: 'walkTo', toX: 840, start: { at: 0 }, duration: 2.2 },
          { id: 'shot-1', type: 'camera', shot: 'wide', start: { at: 0 }, duration: 2.6, ease: 0 },
          line('hello', max.id, 'Mia! You will never guess what I just built.', { at: 2.4 }),
          { id: 'max-wave', type: 'action', elementId: max.id, action: 'wave', start: { at: 0, line: 'hello' }, duration: 1.4 },
          { id: 'max-happy', type: 'expression', elementId: max.id, expression: 'happy', start: { at: 0, line: 'hello' }, duration: 4 },
          { id: 'shot-2', type: 'camera', shot: 'medium', target: max.id, start: { at: 0, line: 'hello' }, duration: 3, ease: 0.6 },
          line('guess', mia.id, 'Please tell me it is not another robot.', { at: 0.3, line: 'hello', edge: 'end' }),
          { id: 'shot-3', type: 'camera', shot: 'close', target: mia.id, start: { at: 0, line: 'guess' }, duration: 3, ease: 0 },
          { id: 'mia-worried', type: 'expression', elementId: mia.id, expression: 'worried', start: { at: 0, line: 'guess' }, duration: 3.5 },
          { id: 'mia-no', type: 'action', elementId: mia.id, action: 'shakeHead', start: { at: 0.8, line: 'guess' }, duration: 1.4 },
        ],
      },
      {
        id: newId(),
        title: 'The reveal',
        placeId: room.id,
        placed: [{ elementId: max.id, x: 840, facing: 'right' }, { elementId: mia.id, x: 1090, facing: 'left' }],
        duration: null,
        transition: 'fade',
        clips: [
          line('better', max.id, 'Better. I built a whole cartoon studio!', { at: 0.6 }),
          { id: 'max-cheer', type: 'action', elementId: max.id, action: 'cheer', start: { at: 1.2, line: 'better' }, duration: 1.8 },
          { id: 'max-joy', type: 'expression', elementId: max.id, expression: 'happy', start: { at: 0 }, duration: 7 },
          line('wow', mia.id, 'Wait. Does that mean we are in it?', { at: 0.4, line: 'better', edge: 'end' }),
          { id: 'mia-gasp', type: 'expression', elementId: mia.id, expression: 'surprised', start: { at: 0, line: 'wow' }, duration: 4 },
          { id: 'mia-think', type: 'action', elementId: mia.id, action: 'think', start: { at: 0, line: 'wow' }, duration: 2.2 },
          { id: 'shot-4', type: 'camera', shot: 'medium', target: mia.id, start: { at: 0, line: 'wow' }, duration: 2.5, ease: 0.5 },
        ],
      },
    ],
  };
}

/** Ten seconds of constant movement with a beep and flash every second, for measuring exports. */
export function syncTestProject(shape: Project['shape'], resolution: Project['resolution']): Project {
  const walker = makeCharacter('Test');
  const street = makePlace('street');
  return {
    ...emptyProject({ name: 'Sync test', shape, resolution }),
    syncTest: true,
    // The test measures its beeps as they are.
    evenSound: false,
    captions: 'off',
    elements: [walker, street],
    scenes: [{
      id: 'sync',
      title: 'Sync test',
      placeId: street.id,
      placed: [{ elementId: walker.id, x: 330, facing: 'right' }],
      duration: 10,
      transition: 'cut',
      clips: [
        { id: 'walk', type: 'action', elementId: walker.id, action: 'walkTo', toX: 1110, start: { at: 0 }, duration: 5.4 },
        { id: 'wave', type: 'action', elementId: walker.id, action: 'wave', start: { at: 6.1 }, duration: 3.1 },
        { id: 'wide', type: 'camera', shot: 'wide', target: walker.id, start: { at: 0 }, duration: 0.5, ease: 0 },
        { id: 'push', type: 'camera', shot: 'medium', target: walker.id, start: { at: 0.5 }, duration: 9, ease: 9 },
      ],
    }],
  };
}
