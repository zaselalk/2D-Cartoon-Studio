import { memo, useEffect, useRef, useState } from 'react';
import { addCharacter, addScene, moveScene } from '../document/edit';
import { layoutProject } from '../document/layout';
import type { Project, Scene } from '../document/schema';
import { newId } from '../document/templates';
import { Icon } from '../Icon';
import { smallStage, snapshot } from '../pictures';
import { formatOf } from '../project';
import type { OpenProject } from '../projectStore';
import type { Stage } from '../stage';
import type { Selection } from './selection';

/** A small picture of each scene, redrawn shortly after the scene or its characters change. */
function useThumbnails(project: Project): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<Stage | null>(null);
  const drawn = useRef(new Map<string, { scene: Scene; characters: Project['characters'] }>());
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
        return last?.scene !== scene || last.characters !== project.characters;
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
        drawn.current.set(scene.id, { scene, characters: project.characters });
      }
      setPictures((current) => ({ ...current, ...next }));
    }, 300);
    return () => clearTimeout(timer);
  }, [stage, project]);

  return pictures;
}

export const SceneList = memo(function SceneList({ open, project, selection, onSelect }: {
  open: OpenProject; project: Project; selection: Selection; onSelect: (selection: Selection) => void;
}) {
  const pictures = useThumbnails(project);
  const { scenes } = layoutProject(project);
  const currentScene = 'sceneId' in selection ? selection.sceneId : scenes[0].scene.id;
  const { width, height } = formatOf(project);
  const [dropAt, setDropAt] = useState<number | null>(null);
  const dragged = useRef<string | null>(null);
  const endDrag = () => { dragged.current = null; setDropAt(null); };
  return (
    <nav className="board panel" aria-label="Scenes and characters">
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
      <h2>Characters</h2>
      <ul className="people">
        {project.characters.map((c) => (
          <li key={c.id}>
            <button
              className={selection.kind === 'character' && selection.characterId === c.id ? 'selected' : ''}
              onClick={() => onSelect({ kind: 'character', characterId: c.id })}
            >
              <i className="face" style={{ background: `linear-gradient(${c.look.hairStyle === 'bald' ? c.look.skin : c.look.hair} 34%, ${c.look.skin} 0 70%, ${c.look.top} 0)` }} />
              <b>{c.name || 'No name'}</b>
            </button>
          </li>
        ))}
        <li>
          <button
            className="add"
            onClick={() => {
              const id = newId();
              open.update((p) => addCharacter(p, currentScene, id));
              onSelect({ kind: 'character', characterId: id });
            }}
          >
            <Icon name="plus" />Add character
          </button>
        </li>
      </ul>
    </nav>
  );
});
