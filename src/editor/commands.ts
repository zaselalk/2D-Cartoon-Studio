/** What can be done to the scene at the playhead. The buttons, menus and keys of the editor all go through these. */
import {
  addAsset, addClip, addElement, addToScene, copyPiece, duplicateThing, findScene, freeTime, removeElement, removeFromScene, removePiece, removeScene, scenesWith, setPlace, turnTo,
  updateElement,
} from '../document/edit';
import { layoutProject, layoutScene, sceneAt } from '../document/layout';
import type { Clip, ClipOf, ElementKind, Facing, Project } from '../document/schema';
import { newId } from '../document/templates';
import { findElement, nameOf } from '../elements';
import { evaluate } from '../evaluate';
import type { Player } from '../player';
import { takeItem } from '../library/store';
import type { OpenProject } from '../projectStore';
import { makeClip, withAction } from './newClips';
import { selectIn, type Selection } from './selection';
import { importImage } from './uploads';

export type AddableType = Exclude<Clip['type'], 'sound'>;

/** Said after something was taken away, for as long as that can simply be undone. */
export interface Notice { text: string; /** The project just after. */ project: Project; /** What to select again when it comes back. */ selection: Selection }

interface Parts {
  open: OpenProject;
  player: Player;
  /** Selects something and moves the preview to its scene. */
  select: (selection: Selection) => void;
  /** Selects something and leaves the preview where it is. */
  setSelection: (selection: Selection) => void;
  onFreshLine: (clipId: string | null) => void;
  onNotice: (notice: Notice) => void;
  onEditWords: (elementId: string) => void;
  onError: (error: unknown) => void;
}
export type Commands = ReturnType<typeof makeCommands>;

/** Seconds after which something that comes into view can be seen. */
const ARRIVED = 0.4;
const quoted = (name: string) => (name ? `“${name}”` : 'It');

export function makeCommands({ open, player, select, setSelection, onFreshLine, onNotice, onEditWords, onError }: Parts) {
  const project = () => open.getState().project;
  /** The scene at the playhead, and the playhead as a time in it. */
  const here = () => {
    const placed = sceneAt(layoutProject(project()), player.getTime());
    return { sceneId: placed.scene.id, at: player.getTime() - placed.start };
  };

  /** Selects a new clip and moves the playhead to it, so that what is added next lines up with it. */
  const showClip = (sceneId: string, clipId: string) => {
    select({ kind: 'clip', sceneId, clipId });
    const now = project();
    const placed = layoutProject(now).scenes.find((s) => s.scene.id === sceneId);
    const clip = placed && layoutScene(placed.scene, now.activeLanguage).clips.find((c) => c.clip.id === clipId);
    if (!clip) return;
    const time = player.getTime() - placed.start;
    const from = clip.start + (clip.clip.type === 'show' ? Math.min(ARRIVED, clip.duration / 2) : 0);
    if (time < from - 1e-6 || time >= clip.end) player.seek(placed.start + from);
  };

  /** Adds a clip at a time, or at the first moment after it when its track is free. */
  const insert = (type: AddableType, elementId: string | undefined, sceneId: string, at: number, finish: (clip: Clip) => Clip = (c) => c, pieceId?: string) => {
    const before = project();
    const scene = findScene(before, sceneId);
    if (!scene) return;
    const free = freeTime(before, sceneId, { type, elementId: type === 'camera' ? undefined : elementId, pieceId }, at);
    // In a scene of fixed length there may be no free time left that would be seen.
    const limit = scene.duration === null ? Infinity : Math.max(0, scene.duration - 0.5);
    const clip = finish(makeClip(type, before, scene, elementId ?? '', free <= limit ? free : Math.min(at, limit), pieceId));
    open.update((p) => addClip(type !== 'camera' && elementId ? addToScene(p, sceneId, elementId) : p, sceneId, clip));
    showClip(sceneId, clip.id);
    onFreshLine(type === 'dialogue' ? clip.id : null);
  };

  /** Takes something away, says so, and goes back to the scene. */
  const takeAway = (change: (p: Project) => Project, text: string, selection: Selection) => {
    const before = project();
    open.update(change);
    if (project() === before) return;
    onNotice({ text, project: project(), selection });
    setSelection({ kind: 'scene', sceneId: here().sceneId });
  };
  const nameIn = (id: string) => quoted(nameOf(project(), id));

  return {
    here,
    insert: (type: AddableType, elementId: string | undefined, sceneId: string, at: number, pieceId?: string) => insert(type, elementId, sceneId, at, undefined, pieceId),
    showClip,
    select,

    /** Adds a clip for an element at the playhead. */
    add(type: AddableType, elementId?: string) {
      const { sceneId, at } = here();
      insert(type, elementId, sceneId, at);
    },
    act(elementId: string, action: ClipOf<'action'>['action']) {
      const { sceneId, at } = here();
      const { characters } = evaluate(project(), player.getTime());
      const x = characters.find((c) => c.id === elementId)?.x ?? 960;
      insert('action', elementId, sceneId, at, (clip) => (clip.type === 'action' ? { ...clip, ...withAction(clip, action, x) } : clip));
    },
    /** Moves a piece of the background from the playhead on, in this scene only. */
    movePiece(pieceId: string) {
      const { sceneId, at } = here();
      const placeId = findScene(project(), sceneId)?.placeId;
      if (placeId !== undefined) insert('move', placeId, sceneId, at, undefined, pieceId);
    },
    feel(elementId: string, expression: ClipOf<'expression'>['expression']) {
      const { sceneId, at } = here();
      insert('expression', elementId, sceneId, at, (clip) => (clip.type === 'expression' ? { ...clip, expression } : clip));
    },

    /** Adds an element where the playhead is. Pictures and words are for a moment, so they get a clip to say when. */
    addNew(kind: ElementKind) {
      const { sceneId, at } = here();
      const id = newId();
      open.update((p) => {
        const next = addElement(p, sceneId, kind, id);
        if (kind === 'place') return setPlace(next, sceneId, id);
        const scene = findScene(next, sceneId);
        if (!scene || (kind !== 'picture' && kind !== 'text')) return next;
        const from = scene.duration === null ? at : Math.min(at, Math.max(0, scene.duration - 1));
        return addClip(next, sceneId, { ...makeClip('show', next, scene, id, from), id: `${id}-shown` });
      });
      if (kind === 'picture' || kind === 'text') showClip(sceneId, `${id}-shown`);
      setSelection({ kind: 'element', elementId: id });
      if (kind === 'text') onEditWords(id);
    },
    /** Puts an element in the scene, or makes a place its background. */
    bringIn(id: string) {
      const { sceneId } = here();
      open.update((p) => (findElement(p, id)?.kind === 'place' ? setPlace(p, sceneId, id) : addToScene(p, sceneId, id)));
      setSelection({ kind: 'element', elementId: id });
    },
    /** Copies something from the library into the scene, or makes it the background. */
    async fromLibrary(itemId: string) {
      const { sceneId } = here();
      const id = await takeItem(open, itemId, undefined, (p, made) => (findElement(p, made)?.kind === 'place' ? setPlace(p, sceneId, made) : addToScene(p, sceneId, made)));
      if (findElement(project(), id)) setSelection({ kind: 'element', elementId: id });
    },
    duplicate(id: string) {
      const { sceneId, at } = here();
      const copy = newId();
      open.update((p) => duplicateThing(p, sceneId, id, at, copy));
      if (findElement(project(), copy)) setSelection({ kind: 'element', elementId: copy });
    },
    /** Another of the same thing in the background. */
    copyPiece(placeId: string, pieceId: string) {
      const copy = newId();
      open.update((p) => copyPiece(p, placeId, pieceId, copy, findScene(p, here().sceneId)));
      setSelection({ kind: 'element', elementId: placeId, pieceId: copy });
    },
    turn(id: string, facing: Facing) {
      const { sceneId, at } = here();
      open.update((p) => turnTo(p, sceneId, id, at, facing));
    },
    async replacePicture(id: string, file: File) {
      try {
        const asset = await importImage(project().id, file);
        open.update((p) => updateElement(addAsset(p, asset), id, 'picture', (e) => ({ ...e, assetId: asset.id })));
      } catch (error) {
        onError(error);
      }
    },
    editWords(id: string) {
      setSelection({ kind: 'element', elementId: id });
      onEditWords(id);
    },
    /** Opens the part of a thing's settings where AI draws it. Nothing is sent. */
    openDrawing(id: string) {
      const scene = findScene(project(), here().sceneId);
      setSelection(scene ? selectIn(project(), scene, id) : { kind: 'element', elementId: id });
      // Its settings are there after the next time the page is drawn.
      requestAnimationFrame(() => requestAnimationFrame(() => {
        const part = document.querySelector('.inspector .drawing-settings');
        if (part instanceof HTMLDetailsElement) part.open = true;
        part?.scrollIntoView({ block: 'start' });
        (part?.querySelector<HTMLElement>('.ask-ai textarea') ?? part?.querySelector<HTMLElement>('textarea, button'))?.focus({ preventScroll: true });
      }));
    },

    removeHere(id: string) {
      const { sceneId } = here();
      const title = findScene(project(), sceneId)?.title;
      takeAway((p) => removeFromScene(p, sceneId, id), `${nameIn(id)} is no longer in ${title ? `“${title}”` : 'this scene'}.`, { kind: 'element', elementId: id });
    },
    removePiece(placeId: string, pieceId: string, name: string) {
      takeAway((p) => removePiece(p, placeId, pieceId), `${quoted(name)} is no longer part of ${nameIn(placeId)}.`, { kind: 'element', elementId: placeId, pieceId });
    },
    deleteEverywhere(id: string) {
      takeAway((p) => removeElement(p, id), `${nameIn(id)} is deleted from the whole cartoon.`, { kind: 'element', elementId: id });
    },
    deleteScene(sceneId: string) {
      takeAway((p) => removeScene(p, sceneId), `${quoted(findScene(project(), sceneId)?.title ?? '')} is deleted.`, { kind: 'scene', sceneId });
    },
    /** Moves the playhead to where an element can first be seen or heard: in this scene if it is there, or else in the first scene with it. */
    goTo(id: string) {
      const p = project();
      const scenes = scenesWith(p, id);
      const scene = scenes.find((s) => s.id === here().sceneId) ?? scenes[0];
      const placed = scene && layoutProject(p).scenes.find((s) => s.scene.id === scene.id);
      if (!placed) return;
      const first = placed.clips.find(({ clip }) => 'elementId' in clip && clip.elementId === id && (clip.type === 'show' || clip.type === 'dialogue'));
      const shown = first?.clip.type === 'show' || findElement(p, id)?.kind === 'narrator' ? first : undefined;
      const from = shown ? shown.start + Math.min(ARRIVED, shown.duration / 2) : placed.start > 0 && scene.transition === 'fade' ? ARRIVED : 0;
      player.seek(placed.start + Math.min(from, Math.max(0, placed.duration - 0.1)));
      setSelection({ kind: 'element', elementId: id });
    },
  };
}
