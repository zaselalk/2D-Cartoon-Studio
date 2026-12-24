/** The settings of one element, and of how it is placed in the scene being worked on. */
import { useState } from 'react';
import { Who } from '../ai/Asking';
import { WithModel } from '../ai/ChooseModel';
import { artOf } from '../ai/needs';
import { useAi } from '../ai/store';
import { VoiceChoice } from '../ai/VoiceChoice';
import { Earlier } from '../ai/Earlier';
import { MakeAgain, MakeButton, MakeProblem } from '../ai/Making';
import { assetSource } from '../ai/work';
import {
  addAsset, addNewPiece, addPiece, arrangePiece, describeElement, pieceIn, scenesWith, setPieceOwn, sharePiece, setWords, STAGE_RANGE, updateElement, updatePiece, updatePlaced,
} from '../document/edit';
import type { Asset, Element, ElementKind, ElementOf, Look, Piece, Placed, PlaceElement, Project, Scene, Speaker } from '../document/schema';
import { acceptArt, usualGround } from '../document/takes';
import { newId } from '../document/templates';
import { elementsOf, findElement, isSpeaker, isStaged, KINDS, nameOf } from '../elements';
import { PEOPLE_DEPTH } from '../elements/world';
import { Icon } from '../Icon';
import { InLibrary } from '../library/InLibrary';
import type { OpenProject } from '../projectStore';
import type { Commands } from './commands';
import { DrawingSettings } from './DrawingSettings';
import { pieceActions, quickActions } from './elementActions';
import { Choice, Color, Field, FileButton, Slider, Toggle } from './fields';
import { BACKGROUND_LABELS, BUILD_LABELS, distanceLabel, FACING_LABELS, HAIR_LABELS, MOTION_LABELS, TEXT_POSITION_LABELS, TEXT_STYLE_LABELS } from './labels';
import { Panel, Section } from './Panel';
import type { Selection } from './selection';
import { IMAGE_TYPES, importImage } from './uploads';
import { Fronts, WearSettings } from './WearSettings';

interface Props {
  open: OpenProject;
  project: Project;
  /** The scene at the playhead. */
  scene: Scene;
  commands: Commands;
  onSelect: (selection: Selection) => void;
  onError: (error: unknown) => void;
  /** In the library, an item is by itself: there are no other scenes to be in. */
  alone?: boolean;
}
type For<K extends ElementKind> = Props & { element: ElementOf<K> };

/** One entry per kind. A new kind of element needs one here. */
const PANELS: { [K in ElementKind]: (props: For<K>) => React.ReactNode } = {
  character: CharacterSettings,
  narrator: NarratorSettings,
  thing: ThingSettings,
  picture: PictureSettings,
  text: TextSettings,
  place: PlaceSettings,
};

export function ElementSettings(props: Props & { element: Element; pieceId?: string }) {
  const { open, project, element, scene, commands, pieceId, alone } = props;
  const { id, kind, name } = element;
  const piece = kind === 'place' ? element.pieces.find((x) => x.id === pieceId) : undefined;
  const thing = piece && findElement(project, piece.elementId);
  if (kind === 'place' && piece && thing?.kind === 'thing') return <PieceSettings key={piece.id} {...props} element={thing} place={element} piece={piece} />;
  const Settings = PANELS[kind] as (p: Props & { element: Element }) => React.ReactNode;
  const entry = scene.placed.find((c) => c.elementId === id);
  const used = scenesWith(project, id).length;
  const inUse = project.scenes.some((s) => s.placeId === id);
  const title = scene.title || 'this scene';
  return (
    <Panel title={KINDS[kind].label} icon={KINDS[kind].icon} actions={alone ? [] : quickActions({ open, project, scene, element, commands })}>
      <Field label="Name">
        <input type="text" value={name} maxLength={80} onChange={(e) => { const next = e.target.value; open.update((p) => describeElement(p, id, { name: next }), `${id}-name`); }} />
      </Field>
      {!alone && <InLibrary open={open} project={project} element={element} />}
      {(isStaged(element) ? !entry : kind === 'place' && scene.placeId !== id) && (
        <div className="buttons">
          <button onClick={() => commands.bringIn(id)}><Icon name="plus" />{kind === 'place' ? `Use it in “${title}”` : `Bring it into “${title}”`}</button>
        </div>
      )}
      {!alone && entry && (kind === 'character' || kind === 'thing') && (
        <Section id="here" title={`In “${title}”`}><PlacedSettings open={open} project={project} scene={scene} entry={entry} kind={kind} /></Section>
      )}
      <Settings {...props} />
      {!alone && <footer>
        <p className="note">In {used} of {project.scenes.length} {project.scenes.length === 1 ? 'scene' : 'scenes'}.{inUse && ' To delete it, first give its scenes another background.'}</p>
        <div className="buttons">
          <button className="danger" disabled={inUse} onClick={() => commands.deleteEverywhere(id)}><Icon name="trash" />Delete everywhere</button>
        </div>
      </footer>}
    </Panel>
  );
}

/** A thing as part of a background: first where it is, then what it looks like. */
function PieceSettings(props: For<'thing'> & { place: PlaceElement; piece: Piece }) {
  const { open, project, element, scene, commands, onSelect, place, piece, alone } = props;
  const isHere = scene.placeId === place.id;
  const { own, ...spot } = isHere ? pieceIn(scene, piece) : { ...piece, own: false };
  const shared = project.scenes.filter((s) => s.placeId === place.id).length > 1;
  const arrange = (to: { x?: number; y?: number; scale?: number }, merge: string) => open.update((p) => arrangePiece(p, place.id, scene.id, piece.id, to), `${scene.id}-${piece.id}-${merge}`);
  const about = { open, project, scene, element: place, pieceId: piece.id, commands };
  return (
    <Panel title="Background piece" icon="thing" actions={quickActions(about)}>
      <Field label="Name">
        <input type="text" value={element.name} maxLength={80} onChange={(e) => { const next = e.target.value; open.update((p) => describeElement(p, element.id, { name: next }), `${element.id}-name`); }} />
      </Field>
      {!alone && <InLibrary open={open} project={project} element={element} />}
      <Section id="here" title="Where it is">
        <p className="note">Part of <button className="link" onClick={() => onSelect({ kind: 'element', elementId: place.id })}>{place.name || 'No name'}</button>. {piece.locked ? 'Locked, so it stays put in the picture.' : 'Drag it in the picture, or by a corner to resize it.'}</p>
        {shared && isHere && (
          <div className="scope" role="group" aria-label="Where changes to its position and size show">
            <button className={own ? '' : 'chosen'} aria-pressed={!own} onClick={() => open.update((p) => setPieceOwn(p, scene, piece, false))} title="Moving it moves it in all of them">Every scene set here</button>
            <button className={own ? 'chosen' : ''} aria-pressed={own} onClick={() => open.update((p) => setPieceOwn(p, scene, piece, true))} title="Moving it leaves the other scenes as they are">Only this scene</button>
            {own && <button className="link" onClick={() => open.update((p) => sharePiece(p, scene, piece))}>Put it like this in every scene</button>}
          </div>
        )}
        <Slider label="Position" value={spot.x} min={-200} max={2120} step={5} onChange={(x) => arrange({ x }, 'x')} />
        <Slider label="Height above ground" value={spot.y} min={0} max={900} step={5} onChange={(y) => arrange({ y }, 'y')} />
        <Slider label="Size" percent value={spot.scale} min={0.1} max={6} step={0.05} onChange={(scale) => arrange({ scale }, 'scale')} />
        <Slider
          label={piece.depth < 0 ? 'Distance: in front of the characters' : piece.depth > 0.6 ? 'Distance: far away' : 'Distance: behind the characters'} value={piece.depth} min={-0.6} max={0.95} step={0.05}
          onChange={(depth) => open.update((p) => updatePiece(p, place.id, piece.id, { depth }), `${piece.id}-depth`)}
        />
        <div className="buttons">{pieceActions(about).map(({ label, icon, run }) => <button key={label} onClick={run}><Icon name={icon!} />{label}</button>)}</div>
      </Section>
      <ThingSettings {...props} />
      <footer>
        <div className="buttons"><button className="danger" onClick={() => commands.deleteEverywhere(element.id)}><Icon name="trash" />Delete everywhere</button></div>
      </footer>
    </Panel>
  );
}

/** Where and how large an element is when a scene starts. */
function PlacedSettings({ open, project, scene, entry, kind }: { open: OpenProject; project: Project; scene: Scene; entry: Placed; kind: 'character' | 'thing' }) {
  const [min, max] = STAGE_RANGE[project.shape];
  const patch = (change: Partial<Placed>, merge: string) =>
    open.update((p) => updatePlaced(p, scene.id, entry.elementId, change), `${scene.id}-${entry.elementId}-${merge}`);
  const element = findElement(project, entry.elementId);
  if (kind === 'character' && element?.kind === 'character') {
    const looksAtUs = scene.clips.some((c) => c.type === 'action' && c.elementId === element.id && c.action === 'turn' && c.facing === 'viewer') || entry.facing === 'viewer';
    return (
      <>
        <Slider label="Starts at" value={entry.x} min={min} max={max} step={5} onChange={(x) => patch({ x }, 'x')} />
        <Slider label={distanceLabel(entry.depth ?? 0)} value={entry.depth ?? 0} min={PEOPLE_DEPTH[0]} max={PEOPLE_DEPTH[1]} step={0.05} onChange={(depth) => patch({ depth }, 'depth')} />
        <Slider label="Height above the ground" value={entry.y ?? 0} min={0} max={900} step={5} onChange={(y) => patch({ y }, 'y')} />
        <Choice label="Faces" value={entry.facing} options={FACING_LABELS} onChange={(facing) => patch({ facing }, 'facing')} />
        {looksAtUs && <Fronts open={open} project={project} element={element} />}
      </>
    );
  }
  return (
    <>
      <Slider label="Starts at" value={entry.x} min={-200} max={2120} step={5} onChange={(x) => patch({ x }, 'x')} />
      <Slider label="Height above ground" value={entry.y ?? 0} min={0} max={900} step={5} onChange={(y) => patch({ y }, 'y')} />
      <Slider label="Size here" percent value={entry.scale ?? 1} min={0.1} max={4} step={0.05} onChange={(scale) => patch({ scale }, 'scale')} />
    </>
  );
}

// --- Shared parts ------------------------------------------------------------

function About({ open, element, label, placeholder }: { open: OpenProject; element: Element; label: string; placeholder?: string }) {
  return (
    <Field label={label}>
      <textarea
        className="grow" rows={2} maxLength={1000} dir="auto" placeholder={placeholder} value={element.about ?? ''}
        onChange={(e) => { const about = e.target.value; open.update((p) => describeElement(p, element.id, { about }), `${element.id}-about`); }}
      />
    </Field>
  );
}

/** A button that adds one of the user's own pictures to the cartoon. */
function OwnPicture({ project, onError, onPicture, children }: Pick<Props, 'project' | 'onError'> & { onPicture: (asset: Asset) => void; children: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <FileButton
      accept={IMAGE_TYPES} waiting={busy}
      onFile={(file) => {
        setBusy(true);
        importImage(project.id, file).then(onPicture).catch(onError).finally(() => setBusy(false));
      }}
    >
      {children}
    </FileButton>
  );
}

function PictureChoice({ open, project, element, onError, hint }: Props & { element: ElementOf<'thing' | 'picture'>; hint: string }) {
  const pictures = project.assets.filter((a) => a.kind === 'image');
  const use = (p: Project, assetId: string | undefined) =>
    updateElement(p, element.id, element.kind, ({ assetId: _, rough: __, change: ___, ...e }: ElementOf<'thing' | 'picture'> & { rough?: string }) => (assetId ? { ...e, assetId } : e) as typeof element);
  const source = assetSource(project, element.assetId);
  const drawn = element.kind === 'thing' && !!element.drawing;
  return (
    <>
      {source && <span className="own-picture"><img src={source} alt="" /></span>}
      {pictures.length > 0 && (
        <Choice
          label="Picture" value={element.assetId ?? ''} options={[['', drawn ? 'None, show the drawing' : 'None yet'], ...pictures.map((a): [string, string] => [a.id, a.name])]}
          onChange={(id) => open.update((p) => use(p, id || undefined))}
        />
      )}
      <OwnPicture project={project} onError={onError} onPicture={(asset) => open.update((p) => use(addAsset(p, asset), asset.id))}>Use my own picture</OwnPicture>
      <p className="note">{source ? hint : drawn ? `If you add one, it is shown instead of the drawing. ${hint}` : `A labelled box stands in until there is a drawing or picture. ${hint}`}</p>
    </>
  );
}

/** Has AI paint a thing or picture from its description. */
function PaintIt({ open, project, element }: Pick<Props, 'open' | 'project'> & { element: ElementOf<'thing' | 'picture'> }) {
  const { value: ai } = useAi();
  if (!ai) return null;
  const { id, name, about, kind, assetId } = element;
  const item = { kind: 'element' as const, elementId: id };
  // Asking for a painting settles how it is made.
  const settle = () => { if (kind === 'thing') open.update((p) => updateElement(p, id, 'thing', (e) => ({ ...e, art: 'painted' }))); };
  return (
    <WithModel open={open} project={project} ai={ai} job="illustrator">
      <div className="buttons">
        {assetId ? <MakeAgain open={open} project={project} item={item} before={settle} what="painting">Paint it again</MakeAgain>
          : <MakeButton open={open} project={project} item={item} before={settle} disabled={!name.trim() && !about?.trim()}><Icon name="ai" />Paint with AI</MakeButton>}
      </div>
      <Earlier open={open} project={project} element={element} />
      <MakeProblem open={open} project={project} item={item} />
      <Who ai={ai} project={project} job="illustrator" />
    </WithModel>
  );
}

function VoiceSettings({ open, project, speaker }: { open: OpenProject; project: Project; speaker: Speaker }) {
  const { value: ai, error } = useAi();
  return (
    <Section id={`voice-${speaker.kind}`} title="Voice" closed={speaker.kind !== 'narrator'} note={speaker.voice ? 'Their own' : "The cartoon's"}>
      {error && <p className="bad">{error}</p>}
      {ai && isSpeaker(speaker) && <VoiceChoice open={open} project={project} speaker={speaker} ai={ai} />}
    </Section>
  );
}

// --- Each kind ---------------------------------------------------------------

function CharacterSettings({ open, project, element }: For<'character'>) {
  const { id, look } = element;
  const patch = (change: Partial<Look>, merge?: string) =>
    open.update((p) => updateElement(p, id, 'character', (c) => ({ ...c, look: { ...c.look, ...change } })), merge && `${id}-${merge}`);
  return (
    <>
      <Section id="look" title="Look">
        <div className="pair">
          {!element.parts?.hair && <Choice label="Hair" value={look.hairStyle} options={HAIR_LABELS} onChange={(hairStyle) => patch({ hairStyle })} />}
          <Choice label="Build" value={look.build} options={BUILD_LABELS} onChange={(build) => patch({ build })} />
        </div>
        <Slider label="Height" percent value={look.height} min={0.5} max={1.25} step={0.01} onChange={(height) => patch({ height }, 'height')} />
        <div className="colors">
          <Color label="Skin" value={look.skin} onChange={(skin) => patch({ skin }, 'skin')} />
          <Color label="Hair" value={look.hair} onChange={(hair) => patch({ hair }, 'hair')} />
          <Color label="Top" value={look.top} onChange={(top) => patch({ top }, 'top')} />
          <Color label="Trousers" value={look.bottom} onChange={(bottom) => patch({ bottom }, 'bottom')} />
          <Color label="Shoes" value={look.shoes} onChange={(shoes) => patch({ shoes }, 'shoes')} />
        </div>
        <div className="pair">
          <Toggle label="Glasses" value={look.glasses} onChange={(glasses) => patch({ glasses })} />
          <Toggle label="Beard" value={look.beard} onChange={(beard) => patch({ beard })} />
        </div>
      </Section>
      <WearSettings open={open} project={project} element={element} />
      <VoiceSettings open={open} project={project} speaker={element} />
    </>
  );
}

function NarratorSettings({ open, project, element }: For<'narrator'>) {
  return (
    <>
      <p className="note">Speaks over the picture and is never seen. Add lines with the Line button, or by double-clicking its row in the timeline.</p>
      <VoiceSettings open={open} project={project} speaker={element} />
    </>
  );
}

function ThingSettings(props: For<'thing'>) {
  const { open, element } = props;
  const { id, height, ratio, assetId, drawing } = element;
  const patch = (change: Partial<ElementOf<'thing'>>, merge: string) => open.update((p) => updateElement(p, id, 'thing', (e) => ({ ...e, ...change })), `${id}-${merge}`);
  return (
    <>
      <Slider label="Usual height" unit="× a person" value={height} min={0.05} max={6} step={0.05} onChange={(v) => patch({ height: v }, 'height')} />
      {!assetId && !drawing && <Slider label="Shape of the box: tall to wide" value={ratio} min={0.2} max={4} step={0.1} onChange={(v) => patch({ ratio: v }, 'ratio')} />}
      <DrawingSettings key={id} open={open} project={props.project} element={element}>
        <About open={open} element={element} label="What it looks like" placeholder="A shiny red sports car, seen from the side" />
      </DrawingSettings>
      <Section id="own-picture" title="Picture" closed={!assetId && artOf(props.project, element) === 'drawn'} note={assetId ? 'In use' : 'None'}>
        <PaintIt {...props} />
        {element.rough && <p className="rough"><b>Look at this one.</b> {element.rough} <button className="link" onClick={() => open.update((p) => acceptArt(p, id))}>It looks fine</button></p>}
        <PictureChoice {...props} hint="PNG or WebP pictures with a see-through background work best." />
      </Section>
    </>
  );
}

function PictureSettings(props: For<'picture'>) {
  const { open, element } = props;
  return (
    <>
      <About open={open} element={element} label="What it shows" placeholder="Workers carving stone steps into the side of a cliff" />
      <PaintIt {...props} />
      <PictureChoice {...props} hint="It fills the whole frame, and its edges may be cut off to fit." />
      <Choice label="While it is shown" value={element.motion} options={MOTION_LABELS} onChange={(motion) => open.update((p) => updateElement(p, element.id, 'picture', (e) => ({ ...e, motion })))} />
    </>
  );
}

function TextSettings({ open, project, element }: For<'text'>) {
  const { id, versions } = element;
  const language = project.activeLanguage;
  return (
    <>
      <Field label="Words">
        <textarea
          rows={2} maxLength={300} dir="auto" value={versions[language]?.text ?? ''} placeholder={Object.values(versions).find((v) => v.text)?.text}
          onChange={(e) => {
            const words = e.target.value;
            open.update((p) => setWords(p, id, language, words), `${id}-words`);
          }}
        />
      </Field>
      {!versions[language]?.text.trim() && Object.values(versions).some((v) => v.text.trim()) && <p className="note">Not translated yet, so the original is shown.</p>}
      <Choice label="Style" value={element.style} options={TEXT_STYLE_LABELS} onChange={(style) => open.update((p) => updateElement(p, id, 'text', (e) => ({ ...e, style })))} />
      <Choice label="Where" value={element.position} options={TEXT_POSITION_LABELS} onChange={(position) => open.update((p) => updateElement(p, id, 'text', (e) => ({ ...e, position })))} />
    </>
  );
}

function PlaceSettings({ open, project, element, scene, onSelect, onError }: For<'place'>) {
  const { id, base, pieces } = element;
  const pictures = project.assets.filter((a) => a.kind === 'image');
  const setBase = (next: PlaceElement['base'], merge?: string) => open.update((p) => updateElement(p, id, 'place', ({ change: _, ...e }) => ({ ...e, base: next })), merge && `${id}-${merge}`);
  const ground = base.kind === 'image' ? base.ground : usualGround(project.shape);
  const things = elementsOf(project, 'thing');
  const select = (piece: string) => onSelect({ kind: 'element', elementId: id, pieceId: piece });
  return (
    <>
      <Section id="base" title="Background">
        <About open={open} element={element} label="What it looks like" placeholder="A dusty road in front of a huge rock" />
        <Choice
          label="Made of" value={base.kind === 'builtin' ? base.name : base.kind === 'color' ? '#color' : `#${base.assetId}`}
          options={[
            ['#color', 'Plain sky and ground'], ...(Object.entries(BACKGROUND_LABELS) as [string, string][]).map(([key, label]): [string, string] => [key, `Ready-made: ${label}`]),
            ...pictures.map((a): [string, string] => [`#${a.id}`, a.name]),
          ]}
          onChange={(value) => setBase(
            value === '#color' ? { kind: 'color', sky: '#bfe3f5', ground: '#a9c77b' }
              : value.startsWith('#') ? { kind: 'image', assetId: value.slice(1), ground }
                : { kind: 'builtin', name: value as keyof typeof BACKGROUND_LABELS })}
        />
        <OwnPicture
          project={project} onError={onError}
          onPicture={(asset) => open.update((p) => updateElement(addAsset(p, asset), id, 'place', ({ change: _, ...e }) => ({ ...e, base: { kind: 'image', assetId: asset.id, ground } })))}
        >
          Use my own picture
        </OwnPicture>
        {base.kind === 'image' && (
          <Slider
            label="Floor height in picture" percent value={1 - base.ground} min={0.05} max={0.6} step={0.01}
            onChange={(v) => setBase({ ...base, ground: +(1 - v).toFixed(2) }, 'ground')}
          />
        )}
        {base.kind === 'color' && (
          <div className="colors">
            <Color label="Sky" value={base.sky} onChange={(sky) => setBase({ ...base, sky }, 'sky')} />
            <Color label="Ground" value={base.ground} onChange={(color) => setBase({ ...base, ground: color }, 'ground-color')} />
          </div>
        )}

      </Section>
      <Section id="pieces" title="Pieces" note={pieces.length ? String(pieces.length) : 'None'}>
        <p className="note">
          {pieces.length === 0 ? 'Add things such as rocks, trees or clouds to build this background up.'
            : scene.placeId === id ? 'Click one here or in the picture, then drag it.' : 'Go to a scene set here to drag them in the picture.'}
        </p>
        {pieces.length > 0 && (
          <ul className="links">
            {pieces.map((piece) => (
              <li key={piece.id}>
                <button onClick={() => select(piece.id)}><Icon name={piece.locked ? 'lock' : 'thing'} /><span>{nameOf(project, piece.elementId) || 'No name'}</span></button>
              </li>
            ))}
          </ul>
        )}
        {things.length > 0 && (
          <Choice
            label="Add a thing you have" value="" options={[['', 'Choose…'], ...things.map((e): [string, string] => [e.id, e.name || 'No name'])]}
            onChange={(thing) => { if (!thing) return; const made = newId(); open.update((p) => addPiece(p, id, thing, made)); select(made); }}
          />
        )}
        <div className="buttons">
          <button onClick={() => { const made = newId(); open.update((p) => addNewPiece(p, id, {}, made)); select(made); }}>New thing</button>
          <OwnPicture
            project={project} onError={onError}
            onPicture={(asset) => {
              const made = newId();
              open.update((p) => addNewPiece(addAsset(p, asset), id, { name: asset.name.slice(0, 80), assetId: asset.id }, made));
              if (findElement(open.getState().project, id)) select(made);
            }}
          >
            From my own picture
          </OwnPicture>
        </div>
      </Section>
    </>
  );
}
