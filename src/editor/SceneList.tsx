import { memo, useEffect, useRef, useState } from 'react';
import { assetSource } from '../ai/work';
import { addScene, moveScene, scenesWith } from '../document/edit';
import { layoutProject } from '../document/layout';
import { type Element, ELEMENT_KINDS, type ElementKind, type Project, type Scene } from '../document/schema';
import { newId } from '../document/templates';
import { elementsOf, KINDS } from '../elements';
import { DrawingView } from '../DrawingView';
import { ChooseItem } from '../library/ChooseItem';
import { linkOf, useLibrary } from '../library/store';
import { Icon } from '../Icon';
import { smallStage, snapshot } from '../pictures';
import { formatOf } from '../project';
import type { OpenProject } from '../projectStore';
import type { Stage } from '../stage';
import type { Commands } from './commands';
import { allActions, isHere } from './elementActions';
import { type Action, Menu, type OpenMenu, under } from './Menu';
import { selectIn, type Selection } from './selection';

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

export const SceneList = memo(function SceneList({ open, project, selection, sceneId, commands }: {
  open: OpenProject; project: Project; selection: Selection; /** The scene at the playhead. */ sceneId: string; commands: Commands;
}) {
  const pictures = useThumbnails(project);
  const { scenes } = layoutProject(project);
  const onSelect = commands.select;
  const sceneHere = project.scenes.find((s) => s.id === sceneId) ?? project.scenes[0];
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [choosing, setChoosing] = useState(false);
  const { width, height } = formatOf(project);
  const elements = ELEMENT_KINDS.flatMap((kind): Element[] => elementsOf(project, kind));
  const inScene = new Set(elements.filter((e) => scenesWith(project, e.id).includes(sceneHere)));
  const here = elements.filter((e) => inScene.has(e));
  const elsewhere = elements.filter((e) => !inScene.has(e));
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
              className={selection.kind === 'scene' && selection.sceneId === scene.id ? 'selected' : scene.id === sceneId ? 'current' : ''} aria-current={scene.id === sceneId}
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
              open.update((p) => addScene(p, sceneHere.id, id));
              onSelect({ kind: 'scene', sceneId: id });
            }}
          >
            <Icon name="plus" />Add scene
          </button>
        </li>
      </ol>
      <header>
        <h2>In this scene</h2>
        <button
          aria-haspopup="menu" title="Add something to this scene"
          onClick={(e) => setMenu({ label: 'Add to this scene', ...under(e.currentTarget), actions: [
            ...ELEMENT_KINDS.map((kind): Action => ({ label: KINDS[kind].label, icon: KINDS[kind].icon, hint: ADD_HINTS[kind], run: () => commands.addNew(kind) })),
            { label: 'From the library', icon: 'library', hint: 'Something you saved from this or another cartoon', run: () => setChoosing(true) },
          ] })}
        >
          <Icon name="plus" />Add
        </button>
      </header>
      <Elements list={here} {...{ open, project, sceneHere, selection, commands, setMenu }} />
      {elsewhere.length > 0 && (
        <>
          <h2 className="elsewhere">Not in this scene</h2>
          <Elements list={elsewhere} away {...{ open, project, sceneHere, selection, commands, setMenu }} />
        </>
      )}
      {menu && <Menu menu={menu} onClose={() => setMenu(null)} />}
      {choosing && <ChooseItem style={project.style} kinds={['character', 'thing', 'place', 'picture']} onClose={() => setChoosing(false)} onChoose={(entry) => commands.fromLibrary(entry.id)} />}
    </nav>
  );
});

function Elements({ list, away, open, project, sceneHere, selection, commands, setMenu }: {
  list: Element[]; /** Whether these are the ones the scene does without. */ away?: boolean; open: OpenProject; project: Project; sceneHere: Scene;
  selection: Selection; commands: Commands; setMenu: (menu: OpenMenu) => void;
}) {
  const { value: library } = useLibrary();
  return (
    <ul className={`people${away ? ' away' : ''}`}>
      {list.map((element) => {
        const { id, kind } = element;
        const name = element.name || 'No name';
        /** In the background, it is the piece there that can be moved. */
        const target = away ? { kind: 'element' as const, elementId: id } : selectIn(project, sceneHere, id);
        const pieceId = target.kind === 'element' ? target.pieceId : undefined;
        const owner = pieceId !== undefined && project.elements.find((e) => e.id === sceneHere.placeId);
        const selectedPiece = selection.kind === 'element' && owner && owner.kind === 'place' && selection.elementId === owner.id ? owner.pieces.find((x) => x.id === selection.pieceId) : undefined;
        const chosen = selection.kind === 'element' && (selectedPiece ? selectedPiece.elementId === id : selection.elementId === id && selection.pieceId === undefined);
        const what = kind === 'place' && !away ? 'Background' : !away && kind === 'thing' && !isHere(sceneHere, element) ? 'In the background' : KINDS[kind].label;
        const openMenu = (at: Pick<OpenMenu, 'x' | 'y'>) => setMenu({ label: name, actions: allActions({ open, project, scene: sceneHere, element: owner || element, pieceId, commands }), ...at });
        return (
          <li key={id} className={chosen ? 'selected' : ''} onContextMenu={(e) => { e.preventDefault(); openMenu({ x: e.clientX, y: e.clientY }); }}>
            <button className="element" aria-pressed={chosen} onClick={() => { if (!selectedPiece || !chosen) commands.select(target); }}>
              <Badge element={element} project={project} />
              <span className="about"><b>{name}</b><small>{linkOf(element.from, library)?.newer ? <span className="newer" title="It has changed in the library">Newer version</span> : what}</small></span>
            </button>
            {away && kind !== 'narrator' && (
              <button className="quiet bring" aria-label={`${kind === 'place' ? 'Use' : 'Bring in'} ${name}`} onClick={() => commands.bringIn(id)} title={kind === 'place' ? 'Make it the background of this scene' : 'Put it in this scene'}>
                <Icon name="plus" /><span>{kind === 'place' ? 'Use here' : 'Bring in'}</span>
              </button>
            )}
            <button className="quiet" aria-haspopup="menu" aria-label={`More for ${name}`} title="More" onClick={(e) => openMenu(under(e.currentTarget))}><Icon name="more" /></button>
          </li>
        );
      })}
    </ul>
  );
}
