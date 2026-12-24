/** Buttons above the timeline that add clips at the playhead: some for one element, some for the scene. */
import { useState } from 'react';
import type { Piece, Project, Scene } from '../document/schema';
import { KINDS, nameOf } from '../elements';
import { Icon } from '../Icon';
import type { Commands } from './commands';
import { FileButton } from './fields';
import { TYPE_LABELS } from './labels';
import { Menu, type OpenMenu, under } from './Menu';
import { actorFor, actorsIn, tracksOf } from './tracks';
import { AUDIO_TYPES } from './uploads';

export function Tools({ project, scene, chosen, piece, commands, onSound }: {
  project: Project; /** The scene at the playhead. */ scene: Scene; /** The selected element, or the one a selected clip is about. */ chosen: string | undefined;
  /** The selected piece of the background. */ piece?: Piece;
  commands: Commands; onSound: (file: File) => Promise<void>;
}) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  const [adding, setAdding] = useState(false);
  const actor = actorFor(project, scene, chosen);
  const name = (piece ? nameOf(project, piece.elementId) : actor?.name) || 'No name';
  const actors = actorsIn(project, scene);
  return (
    <>
      <div className="tools">
        {actor || piece ? (
          <div role="group" aria-label={`Add for ${name} at the playhead`}>
            <button
              className="who" aria-haspopup="menu" aria-label={`These add for ${name}. Choose another`} title="Choose who or what these are for"
              onClick={(e) => setMenu({
                label: 'Add for', ...under(e.currentTarget),
                actions: actors.map((a) => ({ label: a.name || 'No name', hint: KINDS[a.kind].label, on: !piece && a.id === actor?.id, run: () => commands.select({ kind: 'element', elementId: a.id }) })),
              })}
            >
              <Icon name={piece || !actor ? 'thing' : KINDS[actor.kind].icon} /><b>{name}</b><Icon name="next" />
            </button>
            {piece ? (
              <button className="move" onClick={() => commands.movePiece(piece.id)} title={`Move: ${name} goes somewhere else in the background, from the playhead on`}><Icon name="move" /><span>{TYPE_LABELS.move}</span></button>
            ) : actor && tracksOf(actor).map(({ type }) => (
              <button key={type} className={type} onClick={() => commands.add(type, actor.id)} title={`${TYPE_LABELS[type]}: add for ${name} at the playhead`}>
                <Icon name={type} /><span>{TYPE_LABELS[type]}</span>
              </button>
            ))}
          </div>
        ) : <small>Add a character or thing to the scene first.</small>}
        <div role="group" aria-label="Add to the scene at the playhead">
          <small>Scene</small>
          <button className="camera" onClick={() => commands.add('camera', chosen ?? scene.placed[0]?.elementId)} title="Camera: add a shot at the playhead"><Icon name="camera" /><span>Camera</span></button>
          <FileButton accept={AUDIO_TYPES} waiting={adding} onFile={(file) => { setAdding(true); void onSound(file).finally(() => setAdding(false)); }} className="sound" title="Sound: add a file at the playhead"><Icon name="sound" /><span>Sound</span></FileButton>
        </div>
      </div>
      {menu && <Menu menu={menu} onClose={() => setMenu(null)} />}
    </>
  );
}
