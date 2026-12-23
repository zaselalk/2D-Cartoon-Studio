import { SCHEMA_VERSION, type Character, type Look, type Project } from './schema';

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
  return { id: newId(), name, look: { ...BASE_LOOK, ...look } };
}

export interface NewProjectOptions {
  name: string;
  shape: Project['shape'];
  resolution: Project['resolution'];
}

export const UNTITLED = 'Untitled cartoon';

function emptyProject(options: NewProjectOptions): Project {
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
    characters: [],
    scenes: [{
      id: newId(), title: 'Scene 1', background: { kind: 'builtin', name: 'street' },
      cast: [], clips: [], duration: 5, transition: 'cut',
    }],
    assets: [],
    music: null,
    spending: [],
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
    characters: [max, mia],
    scenes: [{
      ...project.scenes[0],
      cast: [{ characterId: max.id, x: 840, facing: 'right' }, { characterId: mia.id, x: 1090, facing: 'left' }],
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
  const line = (id: string, characterId: string, text: string, start: { at: number; line?: string; edge?: 'start' | 'end' }) =>
    ({ id, type: 'dialogue' as const, characterId, start, versions: { en: { text } } });
  return {
    ...emptyProject(options),
    characters: [max, mia],
    scenes: [
      {
        id: newId(),
        title: 'The meeting',
        background: { kind: 'builtin', name: 'street' },
        cast: [{ characterId: max.id, x: 560, facing: 'right' }, { characterId: mia.id, x: 1100, facing: 'left' }],
        duration: null,
        transition: 'cut',
        clips: [
          { id: 'walk-in', type: 'action', characterId: max.id, action: 'walkTo', toX: 840, start: { at: 0 }, duration: 2.2 },
          { id: 'shot-1', type: 'camera', shot: 'wide', start: { at: 0 }, duration: 2.6, ease: 0 },
          line('hello', max.id, 'Mia! You will never guess what I just built.', { at: 2.4 }),
          { id: 'max-wave', type: 'action', characterId: max.id, action: 'wave', start: { at: 0, line: 'hello' }, duration: 1.4 },
          { id: 'max-happy', type: 'expression', characterId: max.id, expression: 'happy', start: { at: 0, line: 'hello' }, duration: 4 },
          { id: 'shot-2', type: 'camera', shot: 'medium', target: max.id, start: { at: 0, line: 'hello' }, duration: 3, ease: 0.6 },
          line('guess', mia.id, 'Please tell me it is not another robot.', { at: 0.3, line: 'hello', edge: 'end' }),
          { id: 'shot-3', type: 'camera', shot: 'close', target: mia.id, start: { at: 0, line: 'guess' }, duration: 3, ease: 0 },
          { id: 'mia-worried', type: 'expression', characterId: mia.id, expression: 'worried', start: { at: 0, line: 'guess' }, duration: 3.5 },
          { id: 'mia-no', type: 'action', characterId: mia.id, action: 'shakeHead', start: { at: 0.8, line: 'guess' }, duration: 1.4 },
        ],
      },
      {
        id: newId(),
        title: 'The reveal',
        background: { kind: 'builtin', name: 'room' },
        cast: [{ characterId: max.id, x: 840, facing: 'right' }, { characterId: mia.id, x: 1090, facing: 'left' }],
        duration: null,
        transition: 'fade',
        clips: [
          line('better', max.id, 'Better. I built a whole cartoon studio!', { at: 0.6 }),
          { id: 'max-cheer', type: 'action', characterId: max.id, action: 'cheer', start: { at: 1.2, line: 'better' }, duration: 1.8 },
          { id: 'max-joy', type: 'expression', characterId: max.id, expression: 'happy', start: { at: 0 }, duration: 7 },
          line('wow', mia.id, 'Wait. Does that mean we are in it?', { at: 0.4, line: 'better', edge: 'end' }),
          { id: 'mia-gasp', type: 'expression', characterId: mia.id, expression: 'surprised', start: { at: 0, line: 'wow' }, duration: 4 },
          { id: 'mia-think', type: 'action', characterId: mia.id, action: 'think', start: { at: 0, line: 'wow' }, duration: 2.2 },
          { id: 'shot-4', type: 'camera', shot: 'medium', target: mia.id, start: { at: 0, line: 'wow' }, duration: 2.5, ease: 0.5 },
        ],
      },
    ],
  };
}

/** Ten seconds of constant movement with a beep and flash every second, for measuring exports. */
export function syncTestProject(shape: Project['shape'], resolution: Project['resolution']): Project {
  const walker = makeCharacter('Test');
  return {
    ...emptyProject({ name: 'Sync test', shape, resolution }),
    syncTest: true,
    characters: [walker],
    scenes: [{
      id: 'sync',
      title: 'Sync test',
      background: { kind: 'builtin', name: 'street' },
      cast: [{ characterId: walker.id, x: 330, facing: 'right' }],
      duration: 10,
      transition: 'cut',
      clips: [
        { id: 'walk', type: 'action', characterId: walker.id, action: 'walkTo', toX: 1110, start: { at: 0 }, duration: 5.4 },
        { id: 'wave', type: 'action', characterId: walker.id, action: 'wave', start: { at: 6.1 }, duration: 3.1 },
        { id: 'wide', type: 'camera', shot: 'wide', target: walker.id, start: { at: 0 }, duration: 0.5, ease: 0 },
        { id: 'push', type: 'camera', shot: 'medium', target: walker.id, start: { at: 0.5 }, duration: 9, ease: 9 },
      ],
    }],
  };
}
