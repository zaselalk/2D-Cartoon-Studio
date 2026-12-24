import { useContext, useEffect, useState } from 'react';
import { Asking, isDemo } from '../ai/Asking';
import { languageName, languageOptions } from '../ai/languages';
import { JOBS, needsModel, OpenModels, WithModel } from '../ai/ChooseModel';
import { useModels } from '../ai/store';
import { speaks } from '../ai/suggest';
import { useTask } from '../ai/tasks';
import type { AiState } from '../ai/types';
import { CartoonCost } from '../ai/UsagePage';
import { VoiceChoice } from '../ai/VoiceChoice';
import { choiceFor } from '../ai/choices';
import { assetSource, choiceForItem, type Item, jobOfItem, make, MAKE, missingItems, translate, translateTask } from '../ai/work';
import { artOf, suggestedArt } from '../ai/needs';
import { describeElement, setVoice, updateElement } from '../document/edit';
import type { AiJob, Art, ElementOf, Project } from '../document/schema';
import { DrawingView } from '../DrawingView';
import { acceptArt, addLanguage, allLines, artToMake, isMade, linesToTranslate, linesToVoice, originalLanguage, placesOf, removeLanguage, showLanguage, wordsToTranslate } from '../document/takes';
import { elementsOf, nameOf, speakersOf } from '../elements';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';

interface Props { open: OpenProject; project: Project; ai: AiState }

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

const UNITS: Partial<Record<AiJob, string>> = { voice: 'voice', background: 'background', drawer: 'drawing', illustrator: 'painting' };

/** How many requests go where, so that nobody is surprised by the bill. */
function requestSummary(project: Project, ai: AiState, items: Item[]): { free: boolean; missing: boolean; parts: string[] } {
  const groups = new Map<string, { item: Item; count: number }>();
  for (const item of items) {
    const { connection, model } = choiceForItem(project, item);
    const key = `${jobOfItem(project, item)}/${connection}/${model}`;
    groups.set(key, { item, count: (groups.get(key)?.count ?? 0) + 1 });
  }
  let free = true;
  let missing = false;
  const parts = [...groups.values()].map(({ item, count }) => {
    const { connection, model } = choiceForItem(project, item);
    const service = ai.connections.find((c) => c.id === connection);
    free &&= !!service?.builtIn;
    missing ||= !service;
    return `${plural(count, UNITS[jobOfItem(project, item)]!)} from ${!service ? 'a service that is not set up here' : service.builtIn ? 'the demo' : `${model} (${service.label})`}`;
  });
  return { free, missing, parts };
}

/** Voices for every line, translations, backgrounds, things and pictures. */
export function VoicesAndArt({ open, project, ai }: Props) {
  const items = missingItems(project);
  const task = useTask(open, MAKE);
  const making = !!task?.running;
  const openModels = useContext(OpenModels);
  const { free, missing, parts } = requestSummary(project, ai, items);
  /** Work for which no model was chosen yet, such as painting things in a cartoon from before that was possible. */
  const [undecided] = [...new Set(items.map((item) => jobOfItem(project, item)))].filter((job) => needsModel(ai, project, job));
  const [player] = useState(() => new Audio());
  useEffect(() => () => player.pause(), [player]);

  return (
    <div className="making">
      <section className="make-all">
        <Asking open={open} task={MAKE} busy="Making voices and art…">
          {items.length === 0
            ? !task?.error && linesToTranslate(project, project.activeLanguage).length === 0 && <p className="good">Every line has a voice{placesOf(project).length + artToMake(project).length > 0 && ', and everything described has its picture'}.</p>
            : undecided ? <WithModel open={open} project={project} ai={ai} job={undecided}>{null}</WithModel> : (
              <div className="make-row">
                <button className="primary" disabled={missing} onClick={() => void make(open, items)}>
                  <Icon name="ai" />Make everything that is missing
                </button>
                <p className="note">
                  Sends <b>{plural(items.length, 'request')}</b>: {parts.join(', ')}. {free ? 'Free.' : 'Your service may charge for each one.'}
                  {openModels && <> <button type="button" className="link" onClick={() => openModels()}>Change models</button></>}
                </p>
              </div>
            )}
        </Asking>
        {task?.error && <p className="note">Whatever was finished before this is kept.</p>}
        <CartoonCost projectId={project.id} />
      </section>
      <Languages open={open} project={project} ai={ai} />
      <Cast open={open} project={project} ai={ai} />
      <Lines open={open} project={project} making={making} player={player} />
      <Places open={open} project={project} making={making} />
      <ArtList open={open} project={project} ai={ai} making={making} />
    </div>
  );
}

/** Replaces what is already there, after a change of voice, model or style. Says the price in requests first. */
function RedoAll({ open, items, making, label }: { open: OpenProject; items: Item[]; making: boolean; label: string }) {
  const [asking, setAsking] = useState(false);
  if (items.length < 2) return null;
  return (
    <div className="buttons">
      {asking && !making ? (
        <>
          <button className="primary" onClick={() => { setAsking(false); void make(open, items); }}>Replace them with {items.length} requests</button>
          <button onClick={() => setAsking(false)}>Keep them</button>
        </>
      ) : <button disabled={making} onClick={() => setAsking(true)}>{label}</button>}
    </div>
  );
}

function Languages({ open, project, ai }: Props) {
  const [removing, setRemoving] = useState(false);
  const { activeLanguage, languages } = project;
  const original = originalLanguage(project);
  const waiting = linesToTranslate(project, activeLanguage).length + wordsToTranslate(project, activeLanguage).length;
  const service = choiceFor(project, 'translator').connection;
  useEffect(() => setRemoving(false), [activeLanguage]);
  return (
    <section>
      <h2>Languages</h2>
      <div className="buttons">
        {languages.map((l) => (
          <button key={l} className={l === activeLanguage ? 'chosen' : ''} aria-pressed={l === activeLanguage} onClick={() => open.update((p) => showLanguage(p, l))}>
            {languageName(l)}{l === original && languages.length > 1 && ' (original)'}
          </button>
        ))}
        <select aria-label="Add a language" value="" onChange={(e) => { const code = e.target.value; open.update((p) => showLanguage(addLanguage(p, code), code)); }}>
          <option value="">Add a language…</option>
          {languageOptions().filter(([code]) => !languages.includes(code)).map(([code, name]) => <option key={code} value={code}>{name}</option>)}
        </select>
      </div>
      {activeLanguage !== original && (
        <Asking open={open} task={translateTask(activeLanguage)} busy={`Translating into ${languageName(activeLanguage)}…`}>
          <div className="buttons">
            {waiting > 0 && (
              <button className="primary" onClick={() => void translate(open, activeLanguage)}>
                <Icon name="ai" />Translate {plural(waiting, 'line')}
              </button>
            )}
            {removing
              ? <><button className="danger" onClick={() => open.update((p) => removeLanguage(p, activeLanguage))}>Remove its lines and voices</button><button onClick={() => setRemoving(false)}>Keep</button></>
              : <button onClick={() => setRemoving(true)}>Remove {languageName(activeLanguage)}</button>}
          </div>
          {waiting > 0 && <p className="note">{isDemo(ai, service) ? 'The demo only marks the lines; it cannot translate.' : 'One request.'} Until a line is translated, the original is shown.</p>}
        </Asking>
      )}
    </section>
  );
}

function Cast({ open, project, ai }: Props) {
  const choice = choiceFor(project, 'voice');
  const { value: models } = useModels(choice.connection, 'speech');
  const model = models?.find((m) => m.id === choice.model);
  const voices = model?.voices ?? [];
  const speakers = speakersOf(project);
  if (speakers.length === 0) return null;
  const mixed = () => open.update((p) => speakers.reduce(
    (next, c, i) => setVoice(next, c.id, { connection: choice.connection, model: choice.model, voice: voices[i % voices.length].id }), p));
  return (
    <section>
      <h2>Who sounds like what</h2>
      {model && speaks(model, project.activeLanguage) === false && (
        <p className="bad">{model.name} does not list {languageName(project.activeLanguage)} among its languages. Choose another voice model before making these lines.</p>
      )}
      {voices.length > 1 && speakers.length > 1 && (
        <div className="buttons"><button onClick={mixed}>Give everyone a different voice</button></div>
      )}
      <ul className="voices">
        {speakers.map((c) => (
          <li key={c.id}>
            <b>{c.name || 'No name'}</b>
            {c.about && <small>{c.about}</small>}
            <VoiceChoice open={open} project={project} speaker={c} ai={ai} />
          </li>
        ))}
      </ul>
    </section>
  );
}

function Lines({ open, project, making, player }: Omit<Props, 'ai'> & { making: boolean; player: HTMLAudioElement }) {
  const lines = allLines(project);
  const waiting = new Set(linesToVoice(project).map(({ clip }) => clip.id));
  const language = project.activeLanguage;
  if (lines.length === 0) return null;
  return (
    <section>
      <h2>Lines</h2>
      <RedoAll
        open={open} making={making} label="Make all voices again"
        items={lines.filter(({ clip }) => clip.versions[language]?.text.trim() && clip.versions[language].take).map(({ scene, clip }) => ({ kind: 'voice', sceneId: scene.id, clipId: clip.id }))}
      />
      <ul className="takes">
        {lines.map(({ scene, clip }) => {
          const version = clip.versions[language];
          const source = assetSource(project, version?.take?.assetId);
          const item: Item = { kind: 'voice', sceneId: scene.id, clipId: clip.id };
          return (
            <li key={`${scene.id}/${clip.id}`}>
              <button
                className="quiet" disabled={!source} aria-label={`Play ${nameOf(project, clip.elementId)}'s line`} title={source ? 'Play' : 'No voice yet'}
                onClick={() => { player.src = source!; void player.play().catch(() => {}); }}
              >
                <Icon name="play" />
              </button>
              <p dir="auto"><b>{nameOf(project, clip.elementId)}</b> {version?.text.trim() ? version.text : <i className="note">Not translated yet</i>}</p>
              <small>{!version?.text.trim() ? '' : !version.take ? 'No voice yet' : waiting.has(clip.id) ? 'Words changed since' : `${version.take.duration.toFixed(1)} s`}</small>
              <button disabled={making || !version?.text.trim()} onClick={() => void make(open, [item])} title="One request">
                {version?.take ? 'Make again' : 'Make'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Places({ open, project, making }: Omit<Props, 'ai'> & { making: boolean }) {
  const places = placesOf(project);
  const without = elementsOf(project, 'place').filter((e) => !e.about?.trim() && project.scenes.some((s) => s.placeId === e.id));
  return (
    <section>
      <h2>Backgrounds</h2>
      <label className="f">
        <span>Art style, the same for every place</span>
        <textarea
          rows={2} maxLength={2000} value={project.style}
          onChange={(e) => { const style = e.target.value; open.update((p) => ({ ...p, style }), 'style'); }}
        />
      </label>
      <RedoAll open={open} making={making} label="Paint them all again" items={places.filter((x) => x.painted).map(({ place }) => ({ kind: 'picture', placeId: place.id }))} />
      <ul className="places">
        {places.map(({ place, scenes, painted }) => {
          return (
            <li key={place.id}>
              <span className="place-picture">
                {place.base.kind === 'image' ? <img src={assetSource(project, place.base.assetId)} alt="" /> : <small>Ready-made background for now</small>}
              </span>
              <div>
                <b>{scenes.map((s) => s.title).join(', ')}</b>
                <textarea
                  rows={3} maxLength={1000} aria-label="What this place looks like" value={place.about ?? ''}
                  onChange={(e) => {
                    const next = e.target.value;
                    open.update((p) => describeElement(p, place.id, { about: next }), `place-${place.id}`);
                  }}
                />
                <div className="buttons">
                  <button disabled={making} onClick={() => void make(open, [{ kind: 'picture', placeId: place.id }])} title="One request">{painted ? 'Paint again' : 'Paint'}</button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {without.length > 0 && (
        <div className="buttons">
          {without.map((e) => (
            <button key={e.id} onClick={() => open.update((p) => describeElement(p, e.id, { about: `${e.name || 'A place'}: ` }))}>
              Describe “{e.name || 'No name'}”
            </button>
          ))}
        </div>
      )}
    </section>
  );
}

const ARTS: Record<Art, string> = { drawn: 'Draw with shapes', painted: 'Paint' };

/** Things and full-screen pictures, each made once however often it is seen. */
function ArtList({ open, project, ai, making }: Props & { making: boolean }) {
  const all = artToMake(project);
  if (all.length === 0) return null;
  const item = (elementId: string): Item => ({ kind: 'element', elementId });
  const blocked = (elementId: string) => needsModel(ai, project, jobOfItem(project, item(elementId)));
  return (
    <section>
      <h2>Things and pictures</h2>
      <p className="note">Each one is made once and used wherever it is seen. Paintings follow the art style above.</p>
      <RedoAll open={open} making={making || all.some((e) => blocked(e.id))} label="Make them all again" items={all.filter(isMade).map((e) => item(e.id))} />
      <ul className="places">
        {all.map((e) => {
          const source = assetSource(project, e.assetId);
          const job = jobOfItem(project, item(e.id));
          const name = e.name || 'No name';
          return (
            <li key={e.id}>
              <span className="place-picture see-through">
                {source ? <img src={source} alt="" /> : e.kind === 'thing' && e.drawing ? <DrawingView drawing={e.drawing} label={name} /> : <small>A labelled box for now</small>}
              </span>
              <div>
                <b>{name}</b>
                <textarea
                  rows={2} maxLength={1000} aria-label={`What ${name} looks like`} value={e.about ?? ''}
                  onChange={(event) => { const about = event.target.value; open.update((p) => describeElement(p, e.id, { about }), `element-${e.id}`); }}
                />
                {e.kind === 'thing' && e.rough && (
                  <p className="rough">
                    <b>Look at this one.</b> {e.rough} You can make it again, or keep it. <button className="link" onClick={() => open.update((p) => acceptArt(p, e.id))}>It looks fine</button>
                  </p>
                )}
                <div className="buttons">
                  <button disabled={making || blocked(e.id)} onClick={() => void make(open, [item(e.id)])} title={blocked(e.id) ? `Choose a model for ${JOBS[job].doing} first` : 'One request'}>{isMade(e) ? 'Make again' : 'Make'}</button>
                  {e.kind === 'thing' && <ArtChoice open={open} thing={e} />}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ArtChoice({ open, thing }: { open: OpenProject; thing: ElementOf<'thing'> }) {
  return (
    <select
      aria-label={`How ${thing.name || 'this'} is made`} value={artOf(thing)}
      onChange={(event) => {
        const art = event.target.value as Art;
        open.update((p) => updateElement(p, thing.id, 'thing', ({ art: _, ...e }) => (suggestedArt(e).art === art ? e : { ...e, art })));
      }}
    >
      {(Object.keys(ARTS) as Art[]).map((art) => <option key={art} value={art}>{ARTS[art]}</option>)}
    </select>
  );
}
