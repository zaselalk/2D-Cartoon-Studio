import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Asking, Who } from '../ai/Asking';
import { useAi } from '../ai/store';
import { useTask } from '../ai/tasks';
import { VoiceChoice } from '../ai/VoiceChoice';
import { changeScene, make, MAKE, sceneTask } from '../ai/work';
import {
  addAsset, addToCast, anchorClip, canFollow, duplicateScene, findClip, findScene, isTakeStale, moveClip, moveScene,
  patchClip, placeOf, removeCharacter, removeFromCast, removeScene, setLineText, STAGE_RANGE, trimClip, updateCharacter, updateScene,
} from '../document/edit';
import { layoutProject, layoutScene } from '../document/layout';
import { type Asset, type Character, type ClipOf, type Look, MOUTH_SHAPES, type Project, type Scene } from '../document/schema';
import { editMouth, mouthIndex, shapeAt, splitMouth, usualGround } from '../document/takes';
import { Icon, type IconName } from '../Icon';
import { type Player, usePlayer } from '../player';
import type { OpenProject } from '../projectStore';
import { Choice, Color, Field, FileButton, NumberField, Slider, Toggle } from './fields';
import {
  ACTION_LABELS, BACKGROUND_LABELS, BUILD_LABELS, clipLabel, EXPRESSION_LABELS, HAIR_LABELS, MOUTH_LABELS, nameOf, SHOT_LABELS, TYPE_LABELS,
} from './labels';
import { withAction } from './newClips';
import type { Selection } from './selection';
import { AUDIO_TYPES, IMAGE_TYPES, importAudio, importImage } from './uploads';

interface Props {
  open: OpenProject;
  project: Project;
  player: Player;
  selection: Selection;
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
  if (selection.kind === 'character') {
    const character = project.characters.find((c) => c.id === selection.characterId);
    return character ? <CharacterSettings key={character.id} {...props} character={character} /> : null;
  }
  const scene = findScene(project, selection.sceneId);
  if (!scene) return null;
  return selection.kind === 'scene'
    ? <SceneSettings key={scene.id} {...props} scene={scene} />
    : <ClipSettings key={`${scene.id}/${selection.clipId}`} {...props} scene={scene} clipId={selection.clipId} />;
}

function Panel({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="inspector panel" aria-label={`${title} settings`}>
      <h2 className={icon}><Icon name={icon} />{title}</h2>
      {children}
    </section>
  );
}

// --- Clips -------------------------------------------------------------------

function ClipSettings({ open, project, player, scene, clipId, freshLine, onDeleteClip, onDuplicateClip }: Props & { scene: Scene; clipId: string }) {
  const clip = findClip(project, scene.id, clipId);
  const placed = layoutScene(scene, project.activeLanguage).clips.find((c) => c.clip.id === clipId);
  if (!clip || !placed) return null;
  const merge = (field: string) => `${clipId}-${field}`;
  const cast = scene.cast.map((c): [string, string] => [c.characterId, nameOf(project, c.characterId)]);
  const lines = scene.clips.filter((c) => c.type === 'dialogue' && canFollow(scene, clipId, c.id));
  const { line, edge = 'start', at } = clip.start;

  return (
    <Panel title={TYPE_LABELS[clip.type]} icon={clip.type}>
      {'characterId' in clip && (
        <Choice
          label="Character" value={clip.characterId} options={cast}
          onChange={(characterId) => open.update((p) => patchClip(p, scene.id, clipId, clip.type, { characterId }))}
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
            <button disabled={making || !version?.text.trim()} onClick={() => void make(open, ai, [{ kind: 'voice', sceneId, clipId: clip.id }])} title="One request to the voice service">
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
        onChange={(action) => patch(withAction(clip, action, placeOf(project, scene.id, clip.characterId, start - 0.001) ?? 960))}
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
        options={[['', 'Everyone'], ...scene.cast.map((c): [string, string] => [c.characterId, nameOf(project, c.characterId)]), ['#place', 'A fixed place']]}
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

function SceneSettings({ open, project, scene, onSelect, onError }: Props & { scene: Scene }) {
  const [busy, setBusy] = useState(false);
  const index = project.scenes.indexOf(scene);
  const [min, max] = STAGE_RANGE[project.shape];
  const { background } = scene;
  const change = (fn: (s: Scene) => Scene, merge?: string) => open.update((p) => updateScene(p, scene.id, fn), merge);
  const pictures = project.assets.filter((a) => a.kind === 'image');
  const outside = project.characters.filter((c) => !scene.cast.some((x) => x.characterId === c.id));
  // Photos and paintings usually have their floor a little lower in wide frames.
  const ground = background.kind === 'image' ? background.ground : usualGround(project.shape);

  const usePicture = async (file: File) => {
    setBusy(true);
    try {
      const asset = await importImage(project.id, file);
      open.update((p) => updateScene(addAsset(p, asset), scene.id, (s) => ({ ...s, background: { kind: 'image', assetId: asset.id, ground } })));
    } catch (error) {
      onError(error);
    } finally {
      setBusy(false);
    }
  };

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
        label="Background"
        value={background.kind === 'builtin' ? background.name : `#${background.assetId}`}
        options={[...(Object.entries(BACKGROUND_LABELS) as [string, string][]), ...pictures.map((a): [string, string] => [`#${a.id}`, a.name])]}
        onChange={(value) => change((s) => ({
          ...s,
          background: value.startsWith('#')
            ? { kind: 'image', assetId: value.slice(1), ground }
            : { kind: 'builtin', name: value as keyof typeof BACKGROUND_LABELS },
        }))}
      />
      <FileButton accept={IMAGE_TYPES} disabled={busy} onFile={usePicture}>{busy ? 'Adding…' : 'Use my own picture'}</FileButton>
      {background.kind === 'image' && (
        <Slider
          label="Floor height in picture" value={1 - background.ground} min={0.05} max={0.6} step={0.01}
          onChange={(v) => change((s) => ({ ...s, background: { ...background, ground: +(1 - v).toFixed(2) } }), `${scene.id}-ground`)}
        />
      )}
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
      {scene.cast.length === 0 && <p className="note">Nobody yet.</p>}
      {scene.cast.map((entry) => {
        const patch = (next: Partial<typeof entry>, merge?: string) => change((s) => ({
          ...s, cast: s.cast.map((c) => (c.characterId === entry.characterId ? { ...c, ...next } : c)),
        }), merge);
        const name = nameOf(project, entry.characterId);
        return (
          <fieldset key={entry.characterId} className="cast">
            <legend>{name}</legend>
            <Slider label="Starts at" value={entry.x} min={min} max={max} step={5} onChange={(x) => patch({ x }, `${scene.id}-${entry.characterId}-x`)} />
            <div className="buttons">
              <button onClick={() => patch({ facing: entry.facing === 'left' ? 'right' : 'left' })}>Faces {entry.facing}</button>
              <button onClick={() => open.update((p) => removeFromCast(p, scene.id, entry.characterId))} aria-label={`Remove ${name} from this scene`}>Remove</button>
            </div>
          </fieldset>
        );
      })}
      {outside.length > 0 && (
        <Choice
          label="Bring in" value="" options={[['', 'Choose…'], ...outside.map((c): [string, string] => [c.id, c.name])]}
          onChange={(id) => { if (id) open.update((p) => addToCast(p, scene.id, id)); }}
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

/** Changes the scene from a sentence, as one step that can be undone. */
function AskAi({ open, project, sceneId }: { open: OpenProject; project: Project; sceneId: string }) {
  const { value: ai } = useAi();
  const [wish, setWish] = useState('');
  if (!ai) return null;
  return (
    <form className="ask-ai" onSubmit={(e) => { e.preventDefault(); void changeScene(open, ai, sceneId, wish).then((ok) => { if (ok) setWish(''); }); }}>
      <Asking open={open} task={sceneTask(sceneId)} busy="Changing the scene…">
        <Field label="Ask AI to change this scene">
          <textarea
            rows={2} maxLength={2000} dir="auto" value={wish} placeholder="Make it funnier, or add a close-up on the last line"
            onChange={(e) => setWish(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
          />
        </Field>
        <button disabled={!wish.trim()}><Icon name="ai" />Change the scene</button>
        <Who ai={ai} project={project} job="director" />
      </Asking>
    </form>
  );
}

// --- Characters --------------------------------------------------------------

function CharacterSettings({ open, project, character }: Props & { character: Character }) {
  const { id, look } = character;
  const patch = (change: Partial<Look>, merge?: string) =>
    open.update((p) => updateCharacter(p, id, (c) => ({ ...c, look: { ...c.look, ...change } })), merge && `${id}-${merge}`);
  const scenes = project.scenes.filter((s) => s.cast.some((c) => c.characterId === id)).length;
  return (
    <Panel title="Character" icon="character">
      <Field label="Name">
        <input
          type="text" value={character.name} maxLength={80}
          onChange={(e) => { const name = e.target.value; open.update((p) => updateCharacter(p, id, (c) => ({ ...c, name })), `${id}-name`); }}
        />
      </Field>
      <Choice label="Hair" value={look.hairStyle} options={HAIR_LABELS} onChange={(hairStyle) => patch({ hairStyle })} />
      <Choice label="Build" value={look.build} options={BUILD_LABELS} onChange={(build) => patch({ build })} />
      <Slider label="Height" value={look.height} min={0.5} max={1.25} step={0.01} onChange={(height) => patch({ height }, 'height')} />
      <div className="colors">
        <Color label="Skin" value={look.skin} onChange={(skin) => patch({ skin }, 'skin')} />
        <Color label="Hair" value={look.hair} onChange={(hair) => patch({ hair }, 'hair')} />
        <Color label="Top" value={look.top} onChange={(top) => patch({ top }, 'top')} />
        <Color label="Trousers" value={look.bottom} onChange={(bottom) => patch({ bottom }, 'bottom')} />
        <Color label="Shoes" value={look.shoes} onChange={(shoes) => patch({ shoes }, 'shoes')} />
      </div>
      <Toggle label="Glasses" value={look.glasses} onChange={(glasses) => patch({ glasses })} />
      <Toggle label="Beard" value={look.beard} onChange={(beard) => patch({ beard })} />
      <VoiceSettings open={open} project={project} character={character} />
      <p className="note">In {scenes} of {project.scenes.length} {project.scenes.length === 1 ? 'scene' : 'scenes'}.</p>
      <div className="buttons">
        <button className="danger" onClick={() => open.update((p) => removeCharacter(p, id))}>Delete with all their clips</button>
      </div>
    </Panel>
  );
}

function VoiceSettings({ open, project, character }: { open: OpenProject; project: Project; character: Character }) {
  const { value: ai, error } = useAi();
  return (
    <>
      <h3>Voice</h3>
      {error && <p className="bad">{error}</p>}
      {ai && <VoiceChoice open={open} project={project} character={character} ai={ai} />}
    </>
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
