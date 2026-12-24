import { memo, useEffect, useRef, useState } from 'react';
import { assetSource } from '../ai/work';
import { addScene, moveScene } from '../document/edit';
import { layoutProject } from '../document/layout';
import { type Element, ELEMENT_KINDS, type ElementKind, type Project, type Scene } from '../document/schema';
import { newId } from '../document/templates';
import { elementsOf, KINDS } from '../elements';
import { DrawingView } from '../DrawingView';
import { Icon } from '../Icon';
import { smallStage, snapshot } from '../pictures';
import { formatOf } from '../project';
import type { OpenProject } from '../projectStore';
import type { Stage } from '../stage';
import type { Selection } from './selection';

const ADD_HINTS: Record<ElementKind, string> = {
  character: 'Someone who walks, acts and speaks',
  narrator: 'A voice over the picture',
  thing: 'A car, a tree, an animal: it can be placed, moved and resized',
  picture: 'A picture that fills the frame for a while',
  text: 'A title, date or fact on screen',
  place: 'A background to use in one or more scenes',
};

/** A tiny sign of what an element looks like. */
function Badge({ element, project }: { element: Element; project: Project }) {
  if (element.kind === 'character') {
    const { hairStyle, skin, hair, top } = element.look;
    return <i className="face" style={{ background: `linear-gradient(${hairStyle === 'bald' ? skin : hair} 34%, ${skin} 0 70%, ${top} 0)` }} />;
  }
  if (element.kind === 'thing' && element.drawing && !element.assetId) return <i className="badge"><DrawingView drawing={element.drawing} /></i>;
  const assetId = element.kind === 'place' ? (element.base.kind === 'image' ? element.base.assetId : undefined) : 'assetId' in element ? element.assetId : undefined;
  const source = assetSource(project, assetId);
  return source ? <img className="badge" src={source} alt="" draggable={false} /> : <i className="badge"><Icon name={KINDS[element.kind].icon} /></i>;
}

/** A small picture of each scene, redrawn shortly after the scene or anything in the cartoon's elements changes. */
function useThumbnails(project: Project): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<Stage | null>(null);
  const drawn = useRef(new Map<string, { scene: Scene; elements: Project['elements'] }>());
  const { shape } = project;

  useEffect(() => {
    let cancelled = false;
    let made: Stage | null = null;
    // Thumbnails are a nicety: without them the list still shows titles.
    smallStage(shape).then((created) => {
      if (cancelled) return created.destroy();
      made = created;
      drawn.current.clear();
      setStage(created);
    }, () => {});
    return () => { cancelled = true; made?.destroy(); setStage(null); };
  }, [shape]);

  useEffect(() => {
    if (!stage) return;
    const timer = setTimeout(async () => {
      const stale = project.scenes.filter((scene) => {
        const last = drawn.current.get(scene.id);
        return last?.scene !== scene || last.elements !== project.elements;
      });
      if (stale.length === 0) return;
      try {
        await stage.setProject(project);
      } catch {
        return;
      }
      const next: Record<string, string> = {};
      for (const { scene, start, duration } of layoutProject(project).scenes) {
        if (!stale.includes(scene)) continue;
        next[scene.id] = snapshot(stage, start + duration / 2);
        drawn.current.set(scene.id, { scene, elements: project.elements });
      }
      setPictures((current) => ({ ...current, ...next }));
    }, 300);
    return () => clearTimeout(timer);
  }, [stage, project]);

  return pictures;
}

export const SceneList = memo(function SceneList({ open, project, selection, onSelect, onAdd }: {
  open: OpenProject; project: Project; selection: Selection; onSelect: (selection: Selection) => void;
  /** Adds a new element of a kind to the scene at the playhead. */
  onAdd: (kind: ElementKind) => void;
}) {
  const pictures = useThumbnails(project);
  const { scenes } = layoutProject(project);
  const currentScene = 'sceneId' in selection ? selection.sceneId : scenes[0].scene.id;
  const { width, height } = formatOf(project);
  const elements = ELEMENT_KINDS.flatMap((kind): Element[] => elementsOf(project, kind));
  const [dropAt, setDropAt] = useState<number | null>(null);
  const dragged = useRef<string | null>(null);
  const endDrag = () => { dragged.current = null; setDropAt(null); };
  return (
    <nav className="board panel" aria-label="Scenes and elements">
      <h2>Scenes</h2>
      <ol className="scenes">
        {scenes.map(({ scene, duration }, i) => (
          <li
            key={scene.id}
            className={dropAt === i ? 'drop' : ''}
            draggable
            onDragStart={(e) => { dragged.current = scene.id; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', scene.title); }}
            onDragOver={(e) => { if (dragged.current) { e.preventDefault(); setDropAt(i); } }}
            onDrop={(e) => {
              e.preventDefault();
              const id = dragged.current;
              endDrag();
              if (!id || id === scene.id) return;
              open.update((p) => moveScene(p, id, i));
              onSelect({ kind: 'scene', sceneId: id });
            }}
            onDragEnd={endDrag}
          >
            <button
              className={'sceneId' in selection && selection.sceneId === scene.id ? 'selected' : ''}
              title={`${scene.title}. Drag to reorder.`}
              onClick={() => onSelect({ kind: 'scene', sceneId: scene.id })}
            >
              <span className="thumb" style={{ aspectRatio: `${width} / ${height}` }}>
                {pictures[scene.id] && <img src={pictures[scene.id]} alt="" draggable={false} />}
              </span>
              <span className="about"><b>{i + 1}. {scene.title}</b><small>{duration.toFixed(1)} s</small></span>
            </button>
          </li>
        ))}
        <li>
          <button
            className="add"
            onClick={() => {
              const id = newId();
              open.update((p) => addScene(p, currentScene, id));
              onSelect({ kind: 'scene', sceneId: id });
            }}
          >
            <Icon name="plus" />Add scene
          </button>
        </li>
      </ol>
      <h2>Elements</h2>
      <ul className="people">
        {elements.map((e) => (
          <li key={e.id}>
            <button
              className={selection.kind === 'element' && selection.elementId === e.id ? 'selected' : ''} title={KINDS[e.kind].label}
              onClick={() => onSelect({ kind: 'element', elementId: e.id })}
            >
              <Badge element={e} project={project} />
              <b>{e.name || 'No name'}</b>
            </button>
          </li>
        ))}
      </ul>
      <div className="add-elements" role="group" aria-label="Add to the cartoon">
        <small>Add</small>
        {ELEMENT_KINDS.map((kind) => (
          <button key={kind} onClick={() => onAdd(kind)} title={ADD_HINTS[kind]}><Icon name={KINDS[kind].icon} />{KINDS[kind].label}</button>
        ))}
      </div>
    </nav>
  );
});
