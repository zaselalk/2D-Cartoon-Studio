import { useContext, useEffect, useState } from 'react';
import { Asking, isDemo } from '../ai/Asking';
import { languageName, languageOptions } from '../ai/languages';
import { JOBS, needsModel, OpenModels, WithModel } from '../ai/ChooseModel';
import { useModels } from '../ai/store';
import { inDollars, speaks } from '../ai/suggest';
import type { AiState } from '../ai/types';
import { CartoonCost } from '../ai/UsagePage';
import { ArtButtons, useArtPrices } from '../ai/ArtButtons';
import { useVoiceIdeas, VoiceChoice } from '../ai/VoiceChoice';
import { choiceFor, voiceFor } from '../ai/choices';
import { Earlier } from '../ai/Earlier';
import { MakeAgain, MakeButton, MakeList, MakeProblem, QueueBar, requestSummary, useMissing } from '../ai/Making';
import { usePriceOf } from '../ai/prices';
import { make, useQueue } from '../ai/queue';
import { assetSource, type Item, itemKey, jobOfItem, translate, translateTask } from '../ai/work';
import { describeElement, setPart, setVoice, setWears, updateElement } from '../document/edit';
import type { ElementOf, Project } from '../document/schema';
import { DrawingView } from '../DrawingView';
import { acceptArt, addLanguage, allLines, artToMake, backgroundPrompt, clothesOf, contextOf, isMade, linesToTranslate, linesToVoice, originalLanguage, picturePrompt, type PlacedLine, placesOf, removeLanguage, showLanguage, thingPrompt, wordsToTranslate } from '../document/takes';
import { usePortraits } from '../editor/portraits';
import { elementsOf, nameOf, speakersOf } from '../elements';
import { Icon } from '../Icon';
import { ToChange } from '../library/InScript';
import type { OpenProject } from '../projectStore';
import { ArtGuide, SightFields, ThingViewChoice } from './ArtGuide';
import { Lines as Words } from './parts';

interface Props { open: OpenProject; project: Project; ai: AiState }

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
const voiceItem = ({ scene, clip }: PlacedLine): Item => ({ kind: 'voice', sceneId: scene.id, clipId: clip.id });

/** Voices for every line, translations, backgrounds, things and pictures. */
export function VoicesAndArt({ open, project, ai }: Props) {
  const items = useMissing(open, project);
  const asked = useQueue(open).jobs.some((j) => j.state !== 'failed');
  const openModels = useContext(OpenModels);
  const usd = usePriceOf(project, ai)(items);
  /** Some work may have no model yet, such as painting things in a cartoon from before that was possible. */
  const { free, missing, undecided, requests, parts } = requestSummary(project, ai, items);
  const [player] = useState(() => new Audio());
  useEffect(() => () => player.pause(), [player]);

  return (
    <div className="making">
      <section className="make-all">
        {items.length === 0
            ? asked ? <p className="note">Everything that is missing has been asked for.</p> : linesToTranslate(project, project.activeLanguage).length === 0 && <p className="good">Every line has a voice{placesOf(project).length + artToMake(project).length > 0 && ', and everything described has its picture'}.</p>
            : undecided ? <WithModel open={open} project={project} ai={ai} job={undecided}>{null}</WithModel> : (
              <div className="make-row">
                <button className="primary" disabled={missing} onClick={() => make(open, items)}>
                  <Icon name="ai" />Make everything that is missing
                </button>
                <p className="note">
                  Sends <b>{plural(requests, 'request')}</b>: {parts.join(', ')}. {free ? 'Free.' : usd ? `Costs ${inDollars(usd)}.` : 'Your service may charge for each one.'}
                  {openModels && <> <button type="button" className="link" onClick={() => openModels()}>Change models</button></>}
                </p>
              </div>
            )}
        <CartoonCost projectId={project.id} />
      </section>
      <Languages open={open} project={project} ai={ai} />
      <Cast open={open} project={project} ai={ai} />
      <Lines open={open} project={project} ai={ai} player={player} />
      <ArtGuide open={open} project={project} ai={ai} />
      <Places open={open} project={project} ai={ai} />
      <ArtList open={open} project={project} ai={ai} />
      <ClothesList open={open} project={project} ai={ai} />
      <QueueBar open={open} />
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
  const missing = useMissing(open, project);
  const lines = linesToVoice(project);
  const ideas = useVoiceIdeas(project);
  if (speakers.length === 0) return null;
  const suited = speakers.every((c) => { const now = voiceFor(project, c); return now.connection === choice.connection && now.model === choice.model && now.voice === ideas.get(c.id)?.voice.id; });
  const useIdeas = () => open.update((p) => speakers.reduce((next, c) => {
    const idea = ideas.get(c.id);
    return idea ? setVoice(next, c.id, { connection: choice.connection, model: choice.model, voice: idea.voice.id }) : next;
  }, p));
  return (
    <section>
      <h2>Who sounds like what</h2>
      {model && speaks(model, project.activeLanguage) === false && (
        <p className="bad">{model.name} does not list {languageName(project.activeLanguage)} among its languages. Choose another voice model before making these lines.</p>
      )}
      {voices.length > 1 && speakers.length > 1 && (
        <div className="make-row"><button disabled={suited} onClick={useIdeas}>{suited ? 'Everyone has the suggested voice' : 'Use the suggested voices'}</button><p className="note">Chosen by how each should sound. Lines that are already spoken keep their voice until you make them again.</p></div>
      )}
      <ul className="voices">
        {speakers.map((c) => {
          const theirs = lines.filter(({ clip }) => clip.elementId === c.id).map(voiceItem).filter((item) => missing.some((m) => itemKey(m) === itemKey(item)));
          return (
          <li key={c.id}>
            <b>{c.name || 'No name'}</b>
            {c.about && <small>{c.about}</small>}
            <VoiceChoice open={open} project={project} speaker={c} ai={ai} />
            {theirs.length > 0 && theirs.length < lines.length && (
              <div className="buttons"><button disabled={requestSummary(project, ai, theirs).missing} onClick={() => make(open, theirs)}><Icon name="ai" />Make {plural(theirs.length, 'missing line')}</button></div>
            )}
          </li>
          );
        })}
      </ul>
    </section>
  );
}

function Lines({ open, project, ai, player }: Props & { player: HTMLAudioElement }) {
  const lines = allLines(project);
  const waiting = new Set(linesToVoice(project).map(({ clip }) => clip.id));
  const language = project.activeLanguage;
  if (lines.length === 0) return null;
  return (
    <section>
      <h2>Lines</h2>
      <MakeList open={open} project={project} ai={ai} what="voice" items={lines.filter(({ clip }) => clip.versions[language]?.text.trim()).map(voiceItem)} />
      <ul className="takes">
        {lines.map(({ scene, clip }) => {
          const version = clip.versions[language];
          const source = assetSource(project, version?.take?.assetId);
          const item = voiceItem({ scene, clip });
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
              <MakeButton open={open} project={project} item={item} disabled={!version?.text.trim()}>{version?.take ? 'Make again' : 'Make'}</MakeButton>
              <MakeProblem open={open} project={project} item={item} />
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function Places({ open, project, ai }: Props) {
  const places = placesOf(project);
  const without = elementsOf(project, 'place').filter((e) => !e.about?.trim() && project.scenes.some((s) => s.placeId === e.id));
  return (
    <section>
      <h2>Backgrounds</h2>
      <MakeList open={open} project={project} ai={ai} what="background" items={places.map(({ place }) => ({ kind: 'picture', placeId: place.id }))} />
      <ul className="places">
        {places.map(({ place, scenes, painted }) => {
          const item: Item = { kind: 'picture', placeId: place.id };
          return (
            <li key={place.id}>
              <span className="place-picture">
                {place.base.kind === 'image' ? <img src={assetSource(project, place.base.assetId)} alt="" /> : <small>Ready-made background for now</small>}
              </span>
              <div>
                <b>{place.name || 'No name'}</b>
                <small>Seen in: {scenes.map((s) => s.title || 'No title').join(', ')}</small>
                <textarea
                  rows={3} maxLength={1000} aria-label={`What ${place.name || 'this place'} looks like`} value={place.about ?? ''}
                  onChange={(e) => {
                    const next = e.target.value;
                    open.update((p) => describeElement(p, place.id, { about: next }), `place-${place.id}`);
                  }}
                />
                <details className="seen-how">
                  <summary>How it is seen{place.landmark && `: ${place.landmark}`}</summary>
                  <SightFields value={place} name={place.name} onChange={(to, merge) => open.update((p) => updateElement(p, place.id, 'place', (e) => ({ ...e, ...to })), merge && `place-${place.id}-${merge}`)} />
                  <Told>{backgroundPrompt(project, place, place.change)}</Told>
                </details>
                {place.change !== undefined && <ToChange open={open} element={place} />}
                {place.rough && (
                  <p className="rough">
                    <b>Look at this one.</b> {place.rough} Say what sets this place apart and paint it again, or keep it. <button className="link" onClick={() => open.update((p) => acceptArt(p, place.id))}>It looks fine</button>
                  </p>
                )}
                <MakeProblem open={open} project={project} item={item} />
                {painted ? <MakeAgain open={open} project={project} item={item} what="painting">Paint again</MakeAgain> : <div className="buttons"><MakeButton open={open} project={project} item={item}>Paint</MakeButton></div>}
                <Earlier open={open} project={project} element={place} />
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

/** Things and full-screen pictures, each made once however often it is seen. */
function ArtList({ open, project, ai }: Props) {
  const all = artToMake(project);
  const prices = useArtPrices(project, ai);
  if (all.length === 0) return null;
  const item = (elementId: string): Item => ({ kind: 'element', elementId });
  const blocked = (elementId: string) => needsModel(ai, project, jobOfItem(project, item(elementId)));
  return (
    <section>
      <h2>Things and pictures</h2>
      <p className="note">Each one is made once and used wherever it is seen. Up to four drawings share one request.</p>
      <MakeList open={open} project={project} ai={ai} what={all.every((e) => e.kind === 'picture') ? 'picture' : all.every((e) => e.kind === 'thing') ? 'thing' : 'thing or picture'} items={all.map((e) => item(e.id))} />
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
                <details className="seen-how">
                  <summary>How it is seen</summary>
                  <div className="sight">
                    {e.kind === 'thing' && <ThingViewChoice value={e} onChange={(view) => open.update((p) => updateElement(p, e.id, 'thing', (x) => ({ ...x, view })))} />}
                    <label className="f">
                      <span>Why we see it</span>
                      <Words label={`Why we see ${name}`} max={300} value={e.why ?? ''} placeholder="It is what the king is proud of" onChange={(why) => open.update((p) => updateElement(p, e.id, e.kind, (x) => ({ ...x, why })), `why-${e.id}`)} />
                    </label>
                  </div>
                  {job === 'drawer' ? <Belongs project={project} element={e} /> : <Told>{e.kind === 'thing' ? thingPrompt(project, e, e.change) : picturePrompt(project, e, e.change)}</Told>}
                </details>
                {e.change !== undefined && <ToChange open={open} element={e} />}
                {e.kind === 'thing' && e.rough && (
                  <p className="rough">
                    <b>Look at this one.</b> {e.rough} You can make it again, or keep it. <button className="link" onClick={() => open.update((p) => acceptArt(p, e.id))}>It looks fine</button>
                  </p>
                )}
                <MakeProblem open={open} project={project} item={item(e.id)} />
                <div className="buttons">
                  {isMade(e)
                    ? <MakeAgain open={open} project={project} item={{ kind: 'element', elementId: e.id }} what={job === 'drawer' ? 'drawing' : 'painting'} disabled={blocked(e.id)} title={blocked(e.id) ? `Choose a model for ${JOBS[job].doing} first` : undefined}>Make again</MakeAgain>
                    : <MakeButton open={open} project={project} item={item(e.id)} disabled={blocked(e.id)} title={blocked(e.id) ? `Choose a model for ${JOBS[job].doing} first` : undefined}>Make</MakeButton>}
                  {e.kind === 'thing' && <ArtButtons open={open} project={project} thing={e} prices={prices} />}
                </div>
                <Earlier open={open} project={project} element={e} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** The whole request for a painting, for whoever wants to know why it came out the way it did. */
const Told = ({ children }: { children: string }) => (
  <details className="told"><summary>What the painter is told</summary><p dir="auto">{children}</p></details>
);

const Belongs = ({ project, element }: { project: Project; element: ElementOf<'thing' | 'picture'> }) => {
  const { where, beside } = contextOf(project, element);
  return where || beside.length > 0 ? <p className="note">The drawing artist gets the art guide, and knows that it is seen {where && `at ${where}`}{beside.length > 0 && ` beside ${beside.join(', ')}`}.</p> : null;
};

/** Hats and tops that say who someone is. */
function ClothesList({ open, project, ai }: Props) {
  const all = clothesOf(project);
  const people = [...new Map(all.map((c) => [c.character.id, c.character])).values()];
  const portraits = usePortraits(people.map((character) => ({ character, moment: 'standing' })));
  if (all.length === 0) return null;
  const blocked = needsModel(ai, project, 'drawer');
  return (
    <section>
      <h2>Clothes</h2>
      <p className="note">Drawn for each character. Until then they wear something plain in the same colour.</p>
      <ul className="places">
        {all.map(({ character: c, slot, words, made }) => {
          const item: Item = { kind: 'clothes', elementId: c.id, slot };
          const picture = portraits[people.indexOf(c)];
          return (
            <li key={`${c.id}/${slot}`}>
              <span className="place-picture">{picture && <img src={picture} alt="" />}</span>
              <div>
                <b>{c.name || 'No name'}: {slot === 'hat' ? 'hat' : 'clothes'}</b>
                <Words label={`What ${c.name || 'they'} should wear`} max={300} value={words} onChange={(next) => open.update((p) => setWears(p, c.id, slot, next), `wears-${c.id}-${slot}`)} />
                <MakeProblem open={open} project={project} item={item} />
                <div className="buttons">
                  <MakeButton open={open} project={project} item={item} disabled={blocked || !words.trim()} title={blocked ? `Choose a model for ${JOBS.drawer.doing} first` : undefined}>{made ? 'Draw again' : 'Draw'}</MakeButton>
                  <button onClick={() => open.update((p) => setPart(p, c.id, slot, null))}>{made ? 'Take it off' : 'Not needed'}</button>
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
