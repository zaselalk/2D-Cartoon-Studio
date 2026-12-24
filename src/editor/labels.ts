import { countLines } from '../document/edit';
import type { Clip, Project } from '../document/schema';
import { nameOf } from '../elements';
import { lineVersion } from '../document/layout';

export const ACTION_LABELS = {
  walkTo: 'Walk', turn: 'Turn', wave: 'Wave', point: 'Point', nod: 'Nod', shakeHead: 'Shake head',
  jump: 'Jump', cheer: 'Cheer', think: 'Think',
} as const;
export const FACING_LABELS = { left: 'Left', viewer: 'To us', right: 'Right' } as const;
export const EXPRESSION_LABELS = {
  neutral: 'Neutral', happy: 'Happy', sad: 'Sad', angry: 'Angry', surprised: 'Surprised', worried: 'Worried',
} as const;
export const SHOT_LABELS = { wide: 'Wide', full: 'Full', medium: 'Medium', close: 'Close-up' } as const;
export const CAPTION_LABELS = { outline: 'White with an outline', bright: 'Yellow with an outline', box: 'White in a dark box', off: 'None' } as const;
export const BACKGROUND_LABELS = { street: 'Street, day', night: 'Street, night', room: 'Room' } as const;
export const HAIR_LABELS = { short: 'Short', long: 'Long', bun: 'Bun', curly: 'Curly', bald: 'Bald' } as const;
export const BUILD_LABELS = { slim: 'Slim', average: 'Average', stocky: 'Stocky' } as const;
/** What each mouth shape is for. The letters are the ones lip-sync tools use. */
export const MOUTH_LABELS = {
  X: 'Rest', A: 'Closed: m, b, p', B: 'Teeth: s, t, ee', C: 'Open: eh', D: 'Wide open: ah',
  E: 'Round: o, er', F: 'Pucker: oo, w', G: 'Lip bite: f, v', H: 'Tongue up: l',
} as const;
export const TYPE_LABELS: Record<Clip['type'], string> = {
  dialogue: 'Line', action: 'Action', expression: 'Expression', camera: 'Camera', show: 'Show', move: 'Move', sound: 'Sound',
};
export const EFFECT_LABELS = { none: 'Nothing, just there', fade: 'A fade', pop: 'A pop', slide: 'A slide' } as const;
export const TELLING_LABELS = { acted: 'Characters act it out', narrated: 'A narrator, over pictures', hosted: 'A host explains it', mixed: 'A narrator and characters' } as const;
export const TEXT_STYLE_LABELS = { title: 'Title', date: 'Date or number', fact: 'Fact, in a box', label: 'Label' } as const;
export const TEXT_POSITION_LABELS = { top: 'Top', middle: 'Middle', bottom: 'Bottom' } as const;
export const MOTION_LABELS = {
  still: 'Stays still', zoomIn: 'Zooms in slowly', zoomOut: 'Zooms out slowly', panLeft: 'Glides left', panRight: 'Glides right',
} as const;

/** How far away someone stands, for the name of the slider that changes it. */
export const distanceLabel = (depth: number) => `Distance: ${depth === 0 ? 'as usual' : depth < 0 ? 'nearer to us' : depth < 0.5 ? 'farther away' : 'far away'}`;

export function clipLabel(project: Project, clip: Clip): string {
  switch (clip.type) {
    case 'dialogue': return lineVersion(clip, project.activeLanguage).text || 'Empty line';
    case 'action': return ACTION_LABELS[clip.action];
    case 'expression': return EXPRESSION_LABELS[clip.expression];
    case 'camera': return clip.target ? `${SHOT_LABELS[clip.shot]}: ${nameOf(project, clip.target)}` : SHOT_LABELS[clip.shot];
    case 'show': {
      const { enter, exit } = clip;
      return enter === 'none' && exit === 'none' ? 'In view' : `In view: ${enter === 'none' ? 'cut' : enter} in, ${exit === 'none' ? 'cut' : exit} out`;
    }
    case 'move': {
      const moves = clip.toX !== undefined || clip.toY !== undefined;
      return clip.toScale === undefined ? 'Move' : moves ? 'Move and resize' : 'Resize';
    }
    case 'sound': return project.assets.find((a) => a.id === clip.assetId)?.name ?? 'Missing sound';
  }
}

/** Says why a cartoon is quiet, so that missing voices do not look like broken sound. */
export function silenceNote(project: Project): string {
  const { lines, silent } = countLines(project);
  if (silent === 0) return '';
  if (silent === lines) return lines === 1 ? 'No voice yet: the line is silent.' : 'No voices yet: the lines are silent.';
  return `${silent} of ${lines} lines ${silent === 1 ? 'has' : 'have'} no voice yet.`;
}
