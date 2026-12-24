/** What can be done with an element, in one place, so that the bar in the picture, the settings and every menu offer the same. */
import { changePieceHere, duplicateScene, moveScene, scenesWith, updateElement, updatePiece, updatePlaced } from '../document/edit';
import type { Element, Project, Scene } from '../document/schema';
import { newId } from '../document/templates';
import type { OpenProject } from '../projectStore';
import type { Commands } from './commands';
import { ACTION_LABELS, EXPRESSION_LABELS, FACING_LABELS, MOTION_LABELS, TEXT_POSITION_LABELS, TEXT_STYLE_LABELS } from './labels';
import type { Action } from './Menu';
import { IMAGE_TYPES } from './uploads';

interface About {
  open: OpenProject;
  project: Project;
  /** The scene at the playhead. */
  scene: Scene;
  element: Element;
  /** A piece of the place, instead of the place itself. */
  pieceId?: string;
  commands: Commands;
}

/** One choice for each entry of a list of labels, with a tick at the one in use now. */
const choose = <L extends Record<string, string>>(labels: L, now: keyof L | null, run: (value: keyof L) => void): Action[] =>
  Object.entries(labels).map(([value, label]) => ({ label, ...(now === null ? {} : { on: value === now }), run: () => run(value) }));

export const isHere = (scene: Scene, element: Element): boolean =>
  scene.placeId === element.id || scene.placed.some((c) => c.elementId === element.id);

/** For the bar beside an element in the picture, and at the top of its menu. */
export function quickActions({ open, project, scene, element, pieceId, commands }: About): Action[] {
  const { id } = element;
  if (element.kind === 'place') {
    const piece = element.pieces.find((x) => x.id === pieceId);
    if (!piece) return [];
    const isShown = scene.placeId === id && !scene.pieces?.[piece.id]?.hidden;
    const change = (to: Partial<typeof piece>) => open.update((p) => updatePiece(p, id, piece.id, to));
    const deeper = (by: number) => change({ depth: +Math.min(0.95, Math.max(-0.6, piece.depth + by)).toFixed(2) });
    const name = project.elements.find((e) => e.id === piece.elementId)?.name ?? '';
    return [
      { label: 'Flip', icon: 'flip', run: () => change({ flip: !piece.flip }) },
      { label: 'Nearer', icon: 'nearer', disabled: piece.depth <= -0.6, run: () => deeper(-0.2) },
      { label: 'Farther', icon: 'farther', disabled: piece.depth >= 0.95, run: () => deeper(0.2) },
      { label: 'Move it over time', icon: 'move', disabled: !isShown, run: () => commands.movePiece(piece.id) },
      { label: 'Hide it in this scene only', icon: 'hide', disabled: !isShown, run: () => open.update((p) => changePieceHere(p, scene.id, piece.id, { hidden: true })) },
      { label: 'Remove from this background', icon: 'close', danger: true, run: () => commands.removePiece(id, piece.id, name) },
    ];
  }
  const entry = scene.placed.find((c) => c.elementId === id);
  if (!entry) return [];
  const remove: Action = { label: 'Remove from this scene', icon: 'close', danger: true, run: () => commands.removeHere(id) };
  const patch = (change: Partial<typeof entry>) => open.update((p) => updatePlaced(p, scene.id, id, change));
  const layer = (now: 'behind' | 'front'): Action => (now === 'behind'
    ? { label: 'Put in front of the characters', icon: 'toFront', run: () => patch({ layer: 'front' }) }
    : { label: 'Put behind the characters', icon: 'toBack', run: () => patch({ layer: 'behind' }) });
  switch (element.kind) {
    case 'character': return [
      { label: 'Say something', icon: 'dialogue', run: () => commands.add('dialogue', id) },
      { label: 'Do something', icon: 'action', choices: choose(ACTION_LABELS, null, (action) => commands.act(id, action)) },
      { label: 'Show a feeling', icon: 'expression', choices: choose(EXPRESSION_LABELS, null, (expression) => commands.feel(id, expression)) },
      { label: 'Turn', icon: 'flip', choices: choose(FACING_LABELS, null, (facing) => commands.turn(id, facing)) },
      remove,
    ];
    case 'thing': return [
      { label: 'Flip', icon: 'flip', run: () => patch({ facing: entry.facing === 'left' ? 'right' : 'left' }) },
      layer(entry.layer ?? 'behind'),
      { label: 'Duplicate', icon: 'copy', run: () => commands.duplicate(id) },
      { label: element.drawing ? 'Change with AI' : 'Create with AI', icon: 'ai', run: () => commands.openDrawing(id) },
      remove,
    ];
    case 'text': return [
      { label: 'Edit the words', icon: 'edit', run: () => commands.editWords(id) },
      { label: 'Style', icon: 'style', choices: choose(TEXT_STYLE_LABELS, element.style, (style) => open.update((p) => updateElement(p, id, 'text', (e) => ({ ...e, style })))) },
      { label: 'Where it goes', icon: 'place', choices: choose(TEXT_POSITION_LABELS, element.position, (position) => open.update((p) => updateElement(p, id, 'text', (e) => ({ ...e, position })))) },
      remove,
    ];
    case 'picture': return [
      { label: 'Movement', icon: 'move', choices: choose(MOTION_LABELS, element.motion, (motion) => open.update((p) => updateElement(p, id, 'picture', (e) => ({ ...e, motion })))) },
      layer(entry.layer ?? 'front'),
      { label: element.assetId ? 'Replace the picture' : 'Use my own picture', icon: 'picture', file: { accept: IMAGE_TYPES, onFile: (file) => void commands.replacePicture(id, file) } },
      remove,
    ];
    case 'narrator': return [];
  }
}

/** The rest of what can be done with a piece of a background. */
export function pieceActions({ open, element, pieceId, commands }: Pick<About, 'open' | 'element' | 'pieceId' | 'commands'>): Action[] {
  const piece = element.kind === 'place' ? element.pieces.find((x) => x.id === pieceId) : undefined;
  if (!piece) return [];
  return [
    { label: 'Add another copy', icon: 'copy', run: () => commands.copyPiece(element.id, piece.id) },
    piece.locked
      ? { label: 'Unlock, so it can be moved', icon: 'unlock', run: () => open.update((p) => updatePiece(p, element.id, piece.id, { locked: undefined })) }
      : { label: 'Lock where it is', icon: 'lock', run: () => open.update((p) => updatePiece(p, element.id, piece.id, { locked: true })) },
  ];
}

export function sceneActions({ open, project, scene, commands }: Pick<About, 'open' | 'project' | 'scene' | 'commands'>): Action[] {
  const index = project.scenes.indexOf(scene);
  const last = project.scenes.length - 1;
  return [
    { label: 'Move earlier', icon: 'earlier', disabled: index === 0, run: () => open.update((p) => moveScene(p, scene.id, index - 1)) },
    { label: 'Move later', icon: 'later', disabled: index === last, run: () => open.update((p) => moveScene(p, scene.id, index + 1)) },
    {
      label: 'Duplicate', icon: 'copy', run: () => {
        const id = newId();
        open.update((p) => duplicateScene(p, scene.id, id));
        commands.select({ kind: 'scene', sceneId: id });
      },
    },
    { label: 'Delete this scene', icon: 'trash', danger: true, disabled: last === 0, run: () => commands.deleteScene(scene.id) },
  ];
}

/** Everything, for a menu. */
export function allActions(about: About): Action[] {
  const { project, scene, element, pieceId, commands } = about;
  const quick = quickActions(about);
  // A piece belongs to its background, so what follows would be about something else.
  if (pieceId !== undefined && quick.length > 0) {
    const [remove] = quick.splice(-1);
    return [...quick, ...pieceActions(about), remove];
  }
  const { id, kind } = element;
  const used = scenesWith(project, id);
  const isBackground = project.scenes.some((s) => s.placeId === id);
  return [
    ...quick,
    ...(kind === 'narrator' ? [{ label: 'Say something', icon: 'dialogue', run: () => commands.add('dialogue', id) } as const]
      : isHere(scene, element) ? []
        : [{ label: kind === 'place' ? 'Use as the background here' : 'Bring into this scene', icon: 'plus', run: () => commands.bringIn(id) } as const]),
    ...(used.length > 0 && !used.includes(scene) ? [{ label: `Go to “${used[0].title || 'its scene'}”`, icon: 'goTo', run: () => commands.goTo(id) } as const] : []),
    {
      label: 'Delete everywhere', icon: 'trash', danger: true, disabled: isBackground,
      hint: isBackground ? 'First give its scenes another background' : used.length > 1 ? `From all ${used.length} scenes it is in` : undefined,
      run: () => commands.deleteEverywhere(id),
    },
  ];
}
