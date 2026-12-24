import { describe, expect, it } from 'vitest';
import { addClip, addElement, removeClip, updateScene } from '../src/document/edit';
import type { Project } from '../src/document/schema';
import { starterProject } from '../src/document/templates';
import { rowsOf } from '../src/editor/rows';
import { actorFor, actorsIn } from '../src/editor/tracks';

const base = starterProject({ name: 'T', shape: 'vertical', resolution: 1080 });
const s0 = base.scenes[0].id;
const labels = (p: Project, id: string, unfolded?: string[]) => rowsOf(p, new Set(unfolded)).filter((r) => r.elementId === id).map((r) => r.label);
const withCar = addElement(base, s0, 'thing', 'car');

describe('timeline rows', () => {
  it('leaves out the empty rows of an element until they are used', () => {
    expect(labels(withCar, 'car')).toEqual(['Shown']);
    expect(rowsOf(withCar).find((r) => r.elementId === 'car')).toMatchObject({ spare: 1 });
    expect(labels(withCar, 'car', ['car'])).toEqual(['Shown', 'Moves']);
    const moving = addClip(withCar, s0, { id: 'go', type: 'move', elementId: 'car', start: { at: 0 }, duration: 1, toX: 300 });
    expect(labels(moving, 'car')).toEqual(['Shown', 'Moves']);
    expect(rowsOf(moving).find((r) => r.elementId === 'car')).toMatchObject({ spare: 0 });
    expect(labels(removeClip(moving, s0, 'go'), 'car')).toEqual(['Shown']);
  });

  it('keeps one named row for an element with nothing in it', () => {
    const p = addElement(base, s0, 'character', 'new');
    expect(labels(p, 'new')).toEqual(['Voice']);
    expect(rowsOf(p).find((r) => r.elementId === 'new')).toMatchObject({ spare: 2, name: p.elements.at(-1)!.name });
    expect(labels(p, 'new', ['new'])).toEqual(['Voice', 'Action', 'Face']);
  });

  it('names the first row that is left, and never drops a clip', () => {
    const p = addClip(addElement(base, s0, 'character', 'new'), s0, { id: 'nod', type: 'action', elementId: 'new', action: 'nod', start: { at: 0 }, duration: 1 });
    expect(rowsOf(p).filter((r) => r.elementId === 'new').map((r) => [r.label, r.name !== undefined])).toEqual([['Action', true]]);
    const shown = rowsOf(p).flatMap((r) => r.items).length;
    expect(shown).toBe(p.scenes.reduce((n, s) => n + s.clips.length, 0));
  });
});

describe('who new clips are for', () => {
  it('is what is chosen, or else a character in the scene', () => {
    const scene = withCar.scenes[0];
    expect(actorFor(withCar, scene, 'car')?.id).toBe('car');
    expect(actorFor(withCar, scene, undefined)?.kind).toBe('character');
    // Nothing can be timed for a background.
    expect(actorFor(withCar, scene, scene.placeId)?.kind).toBe('character');
    expect(actorFor(withCar, scene, 'gone')?.kind).toBe('character');
  });

  it('offers those in the scene and narrators, or everyone when the scene is empty', () => {
    const p = addElement(withCar, s0, 'narrator', 'voice');
    expect(actorsIn(p, p.scenes[0]).map((e) => e.id)).toEqual(expect.arrayContaining(['car', 'voice']));
    expect(actorsIn(p, p.scenes[1]).some((e) => e.id === 'car')).toBe(false);
    const empty = updateScene(withCar, s0, (s) => ({ ...s, placed: [], clips: [] }));
    expect(actorsIn(empty, empty.scenes[0]).map((e) => e.id)).toContain('car');
  });
});
