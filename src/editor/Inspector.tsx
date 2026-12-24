import { useEffect, useRef, useState } from 'react';
import { Asking, Who } from '../ai/Asking';
import { needsModel, WithModel } from '../ai/ChooseModel';
import { useAi } from '../ai/store';
import { useTask } from '../ai/tasks';
import { changeScene, make, MAKE, sceneTask } from '../ai/work';
import {
  addAsset, addToScene, anchorClip, canFollow, changePieceHere, duplicateScene, findClip, findScene, isTakeStale, moveClip, moveScene,
  patchClip, positionAt, removeScene, setLineText, setPlace, STAGE_RANGE, trimClip, updateScene,
} from '../document/edit';
import { layoutProject, layoutScene } from '../document/layout';
import { type Asset, type ClipOf, MOUTH_SHAPES, type PlaceElement, type Project, type Scene } from '../document/schema';
import { editMouth, mouthIndex, shapeAt, splitMouth } from '../document/takes';
import { abilitiesOf, elementsOf, findElement, isStaged, nameOf } from '../elements';
import { placeOf } from '../elements/place';
import { Icon } from '../Icon';
import { type Player, usePlayer } from '../player';
import type { OpenProject } from '../projectStore';
import { ElementSettings, PlacedSettings } from './ElementSettings';
import { Choice, Field, FileButton, NumberField, Panel, Slider, Toggle } from './fields';
import type { Commands } from './commands';
import { ACTION_LABELS, clipLabel, EFFECT_LABELS, EXPRESSION_LABELS, MOUTH_LABELS, SHOT_LABELS, TYPE_LABELS } from './labels';
import { withAction } from './newClips';
import type { Selection } from './selection';
import { ABILITY_OF } from './tracks';
import { AUDIO_TYPES, importAudio } from './uploads';

interface Props {
  open: OpenProject;
  project: Project;
  player: Player;
  selection: Selection;
  /** The scene at the playhead. */
  sceneId: string;
  commands: Commands;
  onSelect: (selection: Selection) => void;
  onError: (error: unknown) => void;
  /** A line just added, whose text is ready to be typed. */
  freshLine: string | null;
  onDeleteClip: () => void;
  onDuplicateClip: () => void;
}

export function Inspector(props: Props) {
  const { project, selection } = props;
  if (selection.kind === 'music') return <MusicSettings {...props} />;
  if (selection.kind === 'element') {
    const element = findElement(project, selection.elementId);
    const here = findScene(project, props.sceneId) ?? project.scenes[0];
    return element ? <ElementSettings key={element.id} {...props} element={element} pieceId={selection.pieceId} scene={here} /> : null;
  }
  const scene = findScene(project, selection.sceneId);
  if (!scene) return null;
  return selection.kind === 'scene'
    ? <SceneSettings key={scene.id} {...props} scene={scene} />
    : <ClipSettings key={`${scene.id}/${selection.clipId}`} {...props} scene={scene} clipId={selection.clipId} />;
}

// --- Clips -------------------------------------------------------------------

function ClipSettings({ open, project, player, scene, clipId, freshLine, onDeleteClip, onDuplicateClip }: Props & { scene: Scene; clipId: string }) {
  const clip = findClip(project, scene.id, clipId);
  const placed = layoutScene(scene, project.activeLanguage).clips.find((c) => c.clip.id === clipId);
  if (!clip || !placed) return null;
  const merge = (field: string) => `${clipId}-${field}`;
  const lines = scene.clips.filter((c) => c.type === 'dialogue' && canFollow(scene, clipId, c.id));
  const { line, edge = 'start', at } = clip.start;

  return (
    <Panel title={TYPE_LABELS[clip.type]} icon={clip.type}>
      {'elementId' in clip && (
        <Choice
          label={clip.type === 'show' || clip.type === 'move' ? 'What' : 'Who'} value={clip.elementId}
          options={project.elements
            .filter((e) => e.id === clip.elementId || (abilitiesOf(e)[ABILITY_OF[clip.type]] && (!isStaged(e) || scene.placed.some((c) => c.elementId === e.id))))
            .map((e): [string, string] => [e.id, e.name || 'No name'])}
          onChange={(elementId) => open.update((p) => patchClip(p, scene.id, clipId, clip.type, { elementId }))}
        />
      )}
      {clip.type === 'dialogue' && <LineSettings open={open} project={project} player={player} start={placed.start} sceneId={scene.id} clip={clip} fresh={freshLine === clip.id} />}
      {clip.type === 'action' && <ActionSettings open={open} project={project} scene={scene} clip={clip} start={placed.start} />}
      {clip.type === 'expression' && (
        <Choice
          label="Expression" value={clip.expression} options={EXPRESSION_LABELS}
          onChange={(expression) => open.update((p) => patchClip(p, scene.id, clipId, 'expression', { expression }))}
        />
      )}
      {clip.type === 'show' && (
        <>
          <Choice label="Comes in with" value={clip.enter} options={EFFECT_LABELS} onChange={(enter) => open.update((p) => patchClip(p, scene.id, clipId, 'show', { enter }))} />
          <Choice label="Leaves with" value={clip.exit} options={EFFECT_LABELS} onChange={(exit) => open.update((p) => patchClip(p, scene.id, clipId, 'show', { exit }))} />
          <p className="note">In this scene, {nameOf(project, clip.elementId) || 'it'} is only seen during clips like this one. Without any, it is there all the time.</p>
        </>
      )}
      {clip.type === 'move' && <MoveSettings open={open} project={project} scene={scene} clip={clip} start={placed.start} />}
      {clip.type === 'camera' && <CameraSettings open={open} project={project} scene={scene} clip={clip} />}
      {clip.type === 'sound' && (
        <Slider
          label="Volume" value={clip.volume} min={0} max={1.5} step={0.05}
          onChange={(volume) => open.update((p) => patchClip(p, scene.id, clipId, 'sound', { volume }), merge('volume'))}
        />
      )}

      <h3>Timing</h3>
      <Choice
        label="Starts" value={line === undefined ? '' : `${edge}/${line}`}
        options={[
          ['', 'At a set time'],
          ...lines.flatMap((l): [string, string][] => {
            const text = clipLabel(project, l).slice(0, 32);
            return [[`start/${l.id}`, `With "${text}"`], [`end/${l.id}`, `After "${text}"`]];
          }),
        ]}
        onChange={(value) => open.update((p) => {
          if (value === '') return anchorClip(p, scene.id, clipId, null);
          const [nextEdge, ...id] = value.split('/');
          const start = { at: 0, line: id.join('/'), edge: nextEdge === 'end' ? 'end' as const : 'start' as const };
          return patchClip(p, scene.id, clipId, clip.type, { start });
        })}
      />
      {line === undefined
        ? (
          <NumberField
            label="Start" unit="s" value={placed.start} min={0} max={600}
            onChange={(v) => open.update((p) => moveClip(p, scene.id, clipId, v), merge('start'))}
          />
        ) : (
          <NumberField
            label="Delay" unit="s" value={at} min={-60} max={600}
            onChange={(v) => open.update((p) => moveClip(p, scene.id, clipId, placed.start + v - at), merge('start'))}
          />
        )}
      {clip.type !== 'dialogue' && (
        <NumberField
          label="Length" unit="s" value={placed.duration} min={0.1} max={600}
          onChange={(v) => open.update((p) => trimClip(p, scene.id, clipId, 'end', placed.start + v), merge('length'))}
        />
      )}
      <div className="buttons">
        <button onClick={onDuplicateClip} title="Ctrl+D"><Icon name="copy" />Duplicate</button>
        <button className="danger" onClick={onDeleteClip} title="Delete key"><Icon name="trash" />Delete</button>
      </div>
    </Panel>
  );
}

function LineSettings({ open, project, player, start, sceneId, clip, fresh }: {
  open: OpenProject; project: Project; player: Player; /** Seconds into the scene. */ start: number; sceneId: string; clip: ClipOf<'dialogue'>; fresh: boolean;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (fresh) box.current?.select(); }, [fresh]);
  const version = clip.versions[project.activeLanguage];
  const { value: ai } = useAi();
  const making = !!useTask(open, MAKE)?.running;
  return (
    <>
      <Field label="Says">
        <textarea
          ref={box} rows={3} maxLength={2000} value={version?.text ?? ''}
          onChange={(e) => {
            const text = e.target.value;
            open.update((p) => setLineText(p, sceneId, clip.id, text), `${clip.id}-text`);
          }}
        />
      </Field>
      <p className="note">
        {!version?.take ? 'No voice yet, so the length is a guess from the text.'
          : isTakeStale(clip, project.activeLanguage) ? 'The words have changed since this voice was made.' : 'Voiced.'}
      </p>
      {ai && (
        <Asking open={open} task={MAKE} busy="Making the voice…">
          <div className="buttons">
            <button disabled={making || !version?.text.trim()} onClick={() => void make(open, [{ kind: 'voice', sceneId, clipId: clip.id }])} title="One request to the voice service">
              <Icon name="ai" />{version?.take ? 'Make the voice again' : 'Make the voice'}
            </button>
          </div>
        </Asking>
      )}
      {version?.take && <MouthSettings open={open} project={project} player={player} sceneId={sceneId} start={start} clip={clip} />}
    </>
  );
}

/** Corrects the mouth at the playhead. The timeline shows all of the line's shapes while it is selected. */
function MouthSettings({ open, project, player, sceneId, start, clip }: {
  open: OpenProject; project: Project; player: Player; sceneId: string; start: number; clip: ClipOf<'dialogue'>;
}) {
  const { mouth, duration } = clip.versions[project.activeLanguage].take!;
  const local = () => player.getTime() - (layoutProject(project).scenes.find((s) => s.scene.id === sceneId)?.start ?? 0) - start;
  const at = usePlayer(player, () => { const t = local(); return t < -1e-6 || t >= duration ? -2 : mouthIndex(mouth, t); });
  const shape = at === -2 ? null : mouth[at]?.shape ?? 'X';
  return (
    <fieldset className="mouths">
      <legend>Mouth at the playhead</legend>
      {shape === null ? <p className="note">Move the playhead onto the line to correct its mouth.</p> : (
        <>
          <div>
            {(['X', ...MOUTH_SHAPES.filter((s) => s !== 'X')] as const).map((s) => (
              <button
                key={s} className={s === shape ? 'chosen' : ''} aria-pressed={s === shape} title={MOUTH_LABELS[s]} aria-label={MOUTH_LABELS[s]}
                onClick={() => open.update((p) => editMouth(p, sceneId, clip.id, shapeAt(Math.max(0, local()), s)))}
              >
                {s}
              </button>
            ))}
          </div>
          <p className="note">{MOUTH_LABELS[shape]}</p>
          <button onClick={() => open.update((p) => editMouth(p, sceneId, clip.id, splitMouth(local())))} title="Cuts this shape in two at the playhead">Split here</button>
        </>
      )}
    </fieldset>
  );
}

function ActionSettings({ open, project, scene, clip, start }: {
  open: OpenProject; project: Project; scene: Scene; clip: ClipOf<'action'>; start: number;
}) {
  const [min, max] = STAGE_RANGE[project.shape];
  const patch = (change: Partial<ClipOf<'action'>>, merge?: string) =>
    open.update((p) => patchClip(p, scene.id, clip.id, 'action', change), merge);
  return (
    <>
      <Choice
        label="Action" value={clip.action} options={ACTION_LABELS}
        onChange={(action) => patch(withAction(clip, action, positionAt(project, scene.id, clip.elementId, start - 0.001)?.x ?? 960))}
      />
      {clip.action === 'walkTo' && (
        <Slider label="Walks to" value={clip.toX ?? 960} min={min} max={max} step={5} onChange={(toX) => patch({ toX }, `${clip.id}-x`)} />
      )}
      {clip.action === 'turn' && (
        <Choice label="Turns to face" value={clip.facing ?? 'left'} options={{ left: 'Left', right: 'Right' }} onChange={(facing) => patch({ facing })} />
      )}
    </>
  );
}

function MoveSettings({ open, project, scene, clip, start }: { open: OpenProject; project: Project; scene: Scene; clip: ClipOf<'move'>; start: number }) {
  const before = positionAt(project, scene.id, clip.elementId, start - 0.001) ?? { x: 960, y: 0 };
  const size = scene.placed.find((c) => c.elementId === clip.elementId)?.scale ?? 1;
  const patch = (change: Partial<ClipOf<'move'>>, merge: string) =>
    open.update((p) => patchClip(p, scene.id, clip.id, 'move', change), `${clip.id}-${merge}`);
  return (
    <>
      <Slider label="Moves to" value={clip.toX ?? before.x} min={-200} max={2120} step={5} onChange={(toX) => patch({ toX }, 'x')} />
      <Slider label="Height above the ground" value={clip.toY ?? before.y} min={0} max={900} step={5} onChange={(toY) => patch({ toY }, 'y')} />
      <Slider label="Size" value={clip.toScale ?? size} min={0.1} max={4} step={0.05} onChange={(toScale) => patch({ toScale }, 'scale')} />
      <p className="note">You can also move the playhead into this clip and drag it in the picture.</p>
    </>
  );
}

function CameraSettings({ open, project, scene, clip }: { open: OpenProject; project: Project; scene: Scene; clip: ClipOf<'camera'> }) {
  const [min, max] = STAGE_RANGE[project.shape];
  const patch = (change: Partial<ClipOf<'camera'>>, merge?: string) =>
    open.update((p) => patchClip(p, scene.id, clip.id, 'camera', change), merge);
  const follow = clip.target ?? (clip.x === undefined ? '' : '#place');
  return (
    <>
      <Choice label="Shot" value={clip.shot} options={SHOT_LABELS} onChange={(shot) => patch({ shot })} />
      <Choice
        label="Looks at" value={follow}
        options={[
          ['', 'Everyone'],
          ...scene.placed.filter((c) => ['character', 'thing'].includes(findElement(project, c.elementId)?.kind ?? ''))
            .map((c): [string, string] => [c.elementId, nameOf(project, c.elementId) || 'No name']),
          ['#place', 'A fixed place'],
        ]}
        onChange={(value) => patch(value === '#place' ? { target: undefined, x: 960 } : { target: value || undefined, x: undefined })}
      />
      {follow === '#place' && (
        <Slider label="Place" value={clip.x ?? 960} min={min} max={max} step={5} onChange={(x) => patch({ x }, `${clip.id}-x`)} />
      )}
      <NumberField
        label="Glide in" unit="s, 0 cuts" value={clip.ease} min={0} max={clip.duration}
        onChange={(ease) => patch({ ease }, `${clip.id}-ease`)}
      />
    </>
  );
}

// --- Scenes ------------------------------------------------------------------

function SceneSettings({ open, project, scene, onSelect }: Props & { scene: Scene }) {
  const index = project.scenes.indexOf(scene);
  const change = (fn: (s: Scene) => Scene, merge?: string) => open.update((p) => updateScene(p, scene.id, fn), merge);
  const place = placeOf(project, scene);
  const outside = project.elements.filter((e) => isStaged(e) && !scene.placed.some((x) => x.elementId === e.id));

  return (
    <Panel title="Scene" icon="scene">
      <AskAi open={open} project={project} sceneId={scene.id} />
      <Field label="Title">
        <input
          type="text" value={scene.title} maxLength={200}
          onChange={(e) => { const title = e.target.value; change((s) => ({ ...s, title }), `${scene.id}-title`); }}
        />
      </Field>
      <Choice
        label="Background" value={scene.placeId}
        options={elementsOf(project, 'place').map((e): [string, string] => [e.id, e.name || 'No name'])}
        onChange={(placeId) => open.update((p) => setPlace(p, scene.id, placeId))}
      />
      {place && <div className="buttons"><button onClick={() => onSelect({ kind: 'element', elementId: place.id })}><Icon name="scene" />Change this background</button></div>}
      {place && place.pieces.length > 0 && <PiecesHere open={open} project={project} scene={scene} place={place} />}
      {index > 0 && (
        <Choice
          label="Comes in with" value={scene.transition} options={{ cut: 'A cut', fade: 'A fade through black' }}
          onChange={(transition) => {
            change((s) => ({ ...s, transition }));
            onSelect({ kind: 'scene', sceneId: scene.id });
          }}
        />
      )}
      <Toggle
        label="Length follows its clips" value={scene.duration === null}
        onChange={(auto) => change((s) => ({ ...s, duration: auto ? null : +layoutScene(s, project.activeLanguage).duration.toFixed(2) }))}
      />
      {scene.duration !== null && (
        <NumberField
          label="Length" unit="s" value={scene.duration} min={0.5} max={600}
          onChange={(duration) => change((s) => ({ ...s, duration }), `${scene.id}-length`)}
        />
      )}

      <h3>In this scene</h3>
      {scene.placed.length === 0 && <p className="note">Nothing yet.</p>}
      {scene.placed.map((entry) => {
        const element = findElement(project, entry.elementId);
        return element && (
          <fieldset key={element.id} className="cast">
            <legend><button className="link" onClick={() => onSelect({ kind: 'element', elementId: element.id })}>{element.name || 'No name'}</button></legend>
            <PlacedSettings open={open} project={project} scene={scene} entry={entry} element={element} />
          </fieldset>
        );
      })}
      {outside.length > 0 && (
        <Choice
          label="Bring in" value="" options={[['', 'Choose…'], ...outside.map((c): [string, string] => [c.id, c.name || 'No name'])]}
          onChange={(id) => { if (id) open.update((p) => addToScene(p, scene.id, id)); }}
        />
      )}

      <div className="buttons">
        <button disabled={index === 0} onClick={() => open.update((p) => moveScene(p, scene.id, index - 1))}>Move earlier</button>
        <button disabled={index === project.scenes.length - 1} onClick={() => open.update((p) => moveScene(p, scene.id, index + 1))}>Move later</button>
        <button onClick={() => {
          open.update((p) => duplicateScene(p, scene.id));
          onSelect({ kind: 'scene', sceneId: open.getState().project.scenes[index + 1].id });
        }}
        >
          Duplicate
        </button>
        <button className="danger" disabled={project.scenes.length === 1} onClick={() => open.update((p) => removeScene(p, scene.id))}>Delete</button>
      </div>
    </Panel>
  );
}

/** What this scene changes about the pieces of a background it may share with others. */
function PiecesHere({ open, project, scene, place }: { open: OpenProject; project: Project; scene: Scene; place: PlaceElement }) {
  return (
    <details className="pieces-here">
      <summary>Pieces of the background, in this scene only</summary>
      {place.pieces.map((piece) => {
        const here = scene.pieces?.[piece.id];
        const moved = here?.x !== undefined || here?.y !== undefined;
        const change = (to: NonNullable<typeof here>, merge?: string) =>
          open.update((p) => changePieceHere(p, scene.id, piece.id, to), merge && `${scene.id}-${piece.id}-${merge}`);
        return (
          <fieldset key={piece.id} className="cast">
            <Toggle label={nameOf(project, piece.elementId) || 'No name'} value={!here?.hidden} onChange={(shown) => (
              shown && !moved ? open.update((p) => changePieceHere(p, scene.id, piece.id, null)) : change({ hidden: !shown }))}
            />
            {!here?.hidden && (
              <Slider label="Position here" value={here?.x ?? piece.x} min={0} max={1920} step={5} onChange={(x) => change({ x }, 'x')} />
            )}
            {moved && <div className="buttons"><button onClick={() => open.update((p) => changePieceHere(p, scene.id, piece.id, null))}>Put it back</button></div>}
          </fieldset>
        );
      })}
    </details>
  );
}

/** Changes the scene from a sentence, as one step that can be undone. */
function AskAi({ open, project, sceneId }: { open: OpenProject; project: Project; sceneId: string }) {
  const { value: ai } = useAi();
  const [wish, setWish] = useState('');
  if (!ai) return null;
  return (
    <form className="ask-ai" onSubmit={(e) => { e.preventDefault(); if (needsModel(ai, project, 'director')) return; void changeScene(open, sceneId, wish).then((ok) => { if (ok) setWish(''); }); }}>
      <Asking open={open} task={sceneTask(sceneId)} busy="Changing the scene…">
        <Field label="Ask AI to change this scene">
          <textarea
            rows={2} maxLength={2000} dir="auto" value={wish} placeholder="Make it funnier, or add a close-up on the last line"
            onChange={(e) => setWish(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          />
        </Field>
        <WithModel open={open} project={project} ai={ai} job="director">
          <button disabled={!wish.trim()}><Icon name="ai" />Change the scene</button>
          <Who ai={ai} project={project} job="director" />
        </WithModel>
      </Asking>
    </form>
  );
}

// --- Music -------------------------------------------------------------------

function MusicSettings({ open, project, onError }: Props) {
  const [busy, setBusy] = useState(false);
  const { music } = project;
  const sounds = project.assets.filter((a) => a.kind === 'audio');
  const use = (asset: Asset) => (p: Project): Project => ({ ...p, music: { assetId: asset.id, volume: p.music?.volume ?? 0.3 } });
  const upload = async (file: File) => {
    setBusy(true);
    try {
      const asset = await importAudio(project.id, file);
      open.update((p) => use(asset)(addAsset(p, asset)));
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Panel title="Music" icon="music">
      <p className="note">Plays under the whole cartoon and repeats if it is shorter.</p>
      <Choice
        label="Track" value={music?.assetId ?? ''} options={[['', 'None'], ...sounds.map((a): [string, string] => [a.id, a.name])]}
        onChange={(id) => {
          const asset = sounds.find((a) => a.id === id);
          open.update((p) => (asset ? use(asset)(p) : { ...p, music: null }));
        }}
      />
      <FileButton accept={AUDIO_TYPES} disabled={busy} onFile={upload}>{busy ? 'Adding…' : 'Add a music file'}</FileButton>
      {music && (
        <Slider
          label="Volume" value={music.volume} min={0} max={1} step={0.02}
          onChange={(volume) => open.update((p) => (p.music ? { ...p, music: { ...p.music, volume } } : p), 'music-volume')}
        />
      )}
    </Panel>
  );
}
