import { memo, useEffect, useRef, useState } from 'react';
import { addCharacter, addScene } from '../document/edit';
import { layoutProject } from '../document/layout';
import type { Project, Scene } from '../document/schema';
import { newId } from '../document/templates';
import { formatOf, type Format } from '../project';
import type { OpenProject } from '../projectStore';
import { Stage } from '../stage';
import type { Selection } from './selection';

const THUMB_SHORT_SIDE = 160;

/** A small picture of each scene, redrawn shortly after the scene or its characters change. */
function useThumbnails(project: Project): Record<string, string> {
  const [pictures, setPictures] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<Stage | null>(null);
  const drawn = useRef(new Map<string, { scene: Scene; characters: Project['characters'] }>());
  const { shape } = project;

  useEffect(() => {
    let cancelled = false;
    let made: Stage | null = null;
    const full = formatOf({ shape, resolution: 1080 });
    const k = THUMB_SHORT_SIDE / 1080;
    const small: Format = { ...full, width: Math.round(full.width * k), height: Math.round(full.height * k), scale: k };
    // Thumbnails are a nicety: without them the list still shows titles.
    Stage.create(small).then((created) => {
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
        stage.render(start + duration / 2);
        next[scene.id] = stage.canvas.toDataURL('image/jpeg', 0.8);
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
  return (
    <nav className="side" aria-label="Scenes and characters">
      <h2>Scenes</h2>
      <ol>
        {scenes.map(({ scene, duration }, i) => (
          <li key={scene.id}>
            <button
              className={'sceneId' in selection && selection.sceneId === scene.id ? 'selected' : ''}
              onClick={() => onSelect({ kind: 'scene', sceneId: scene.id })}
            >
              <span className="thumb" style={{ aspectRatio: `${width} / ${height}` }}>
                {pictures[scene.id] && <img src={pictures[scene.id]} alt="" />}
              </span>
              <span className="about"><b>{i + 1}. {scene.title}</b><small>{duration.toFixed(1)} s</small></span>
            </button>
          </li>
        ))}
      </ol>
      <button onClick={() => {
        const id = newId();
        open.update((p) => addScene(p, currentScene, id));
        onSelect({ kind: 'scene', sceneId: id });
      }}
      >
        Add scene
      </button>
      <h2>Characters</h2>
      <ul>
        {project.characters.map((c) => (
          <li key={c.id}>
            <button
              className={selection.kind === 'character' && selection.characterId === c.id ? 'selected' : ''}
              onClick={() => onSelect({ kind: 'character', characterId: c.id })}
            >
              <i className="swatch" style={{ background: c.look.top }} /><b>{c.name || 'No name'}</b>
            </button>
          </li>
        ))}
      </ul>
      <button onClick={() => {
        const id = newId();
        open.update((p) => addCharacter(p, currentScene, id));
        onSelect({ kind: 'character', characterId: id });
      }}
      >
        Add character
      </button>
    </nav>
  );
});
