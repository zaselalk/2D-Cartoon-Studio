import { type CSSProperties, useMemo, useState } from 'react';
import { Asking, Who } from '../ai/Asking';
import { ArtButtons, useArtPrices } from '../ai/ArtButtons';
import { languageName } from '../ai/languages';
import { thingsToMake } from '../ai/needs';
import { findItems, writeScript } from '../ai/work';
import { doubtful, givesAmount, isReal, unsupportedNumbers, usedFacts } from '../document/facts';
import type { Fact, Project, Script, ScriptItem, ScriptPlace, Telling } from '../document/schema';
import { addAsked, forgetAsked, leftOut } from '../document/guide';
import { describePlace, lengthGap, scriptSeconds, setScenePlace, setScript, setStory, speakersIn, spokenLines } from '../document/storyboard';
import { newId } from '../document/templates';
import { Choice, Field } from '../editor/fields';
import { TELLING_LABELS } from '../editor/labels';
import { KINDS } from '../elements';
import { Icon } from '../Icon';
import { copyFor, InScript } from '../library/InScript';
import { usePosters } from '../library/ItemCard';
import type { LibraryEntry } from '../library/items';
import { dress } from '../library/script';
import { useLibrary } from '../library/store';
import { ArtGuide, SightFields, ThingViewChoice } from './ArtGuide';
import { Source } from './Facts';
import { Lines, plural, type StepProps } from './parts';

const NOTHING: LibraryEntry[] = [];

type Change = (fn: (s: Script) => Script, merge?: string) => void;
type ScriptScene = Script['scenes'][number];

export function ScriptStep({ open, project, ai, script, onDone, onFacts }: StepProps & { script: Script; onDone: () => void; onFacts: () => void }) {
  const [note, setNote] = useState('');
  const change: Change = (fn, merge) => open.update((p) => setScript(p, fn), merge);
  const changeScene = (id: string, fn: (s: ScriptScene) => ScriptScene, merge?: string) =>
    change((s) => ({ ...s, scenes: s.scenes.map((x) => (x.id === id ? fn(x) : x)) }), merge);
  const staged = !['script', 'models'].includes(project.story!.step);
  const ready = script.scenes.some((s) => spokenLines(s).length > 0);
  const speakers = speakersIn(script);
  const people = speakers.map((c): [string, string] => [c.id, c.name]);
  const facts = usedFacts(project);
  const real = isReal(project);
  const doubts = facts.length > 0 || real ? doubtful(script, facts) : 0;
  const { seconds } = project.story!;
  const gap = lengthGap(script, seconds);
  const current = Math.round(scriptSeconds(script));
  const telling = project.story!.telling ?? script.telling;
  const { value } = useLibrary();
  const library = value ?? NOTHING;
  const marked = script.library?.map((m) => m.item).join();
  usePosters(useMemo(() => library.filter((e) => marked?.split(',').includes(e.id)), [library, marked]));
  const taken = [...new Set(script.library?.filter((m) => m.way !== 'new').flatMap((m) => { const e = copyFor(project, m.for); return e ? [e.name] : []; }))];
  const rewrite = (wish: string) => writeScript(open, project.languages[0], wish);
  return (
    <div className="step narrow">
      <h1>Read the script</h1>
      <p className="note">Change anything you like. About {current} seconds long, in {languageName(project.languages[0])}.</p>
      {taken.length > 0 ? <p className="from-note"><Icon name="library" /><span>From your library: <b>{taken.join(', ')}</b>. Decide below for each whether to use it, extend it or make a new one.</span></p>
        : script.library && library.length > 0 && <p className="note">The writer looked through your library and found nothing that fits.</p>}
      {gap && (
        <Asking open={open} task="script" busy="Rewriting the script…">
          <div className="buttons length">
            <p><b>About {current} seconds, you asked for {seconds}.</b></p>
            <button
              onClick={() => void rewrite(gap === 'short'
                ? `It is too short: it takes about ${current} seconds and should take about ${seconds}. Keep the lines that are there and add new ones that tell more of the story${facts.length ? ', using facts that are not used yet' : ''}.`
                : `It is too long: it takes about ${current} seconds and should take about ${seconds}. Leave out what matters least and keep the rest as it is.`)}
            >
              <Icon name="ai" />Make it {gap === 'short' ? 'longer' : 'shorter'}
            </button>
            <small className="note">One request to the writer.</small>
          </div>
        </Asking>
      )}
      {doubts > 0 && facts.length === 0 && (
        <p className="bad">{doubts === 1 ? 'One number has' : 'Some numbers have'} no source, because the script was written without facts. Look for the red notes. <button className="link" onClick={onFacts}>Find the facts first</button></p>
      )}
      {doubts > 0 && facts.length > 0 && <p className="bad">{plural(doubts, 'line')} {doubts === 1 ? 'has a number' : 'have numbers'} that the facts do not mention. Look for the red notes.</p>}
      <LeftOut script={script} change={change} />
      <div className="three">
        <Choice
          label="How it is told" value={telling ?? ''} options={[...(telling ? [] : [['', 'Not said'] as [string, string]]), ...Object.entries(TELLING_LABELS)]}
          onChange={(next) => open.update((p) => setStory(p, { telling: (next || undefined) as Telling | undefined }))}
        />
      </div>
      {telling && telling !== script.telling && (
        <Asking open={open} task="script" busy="Rewriting the script…">
          <div className="buttons">
            <button onClick={() => void rewrite('Tell the same story in the way "telling" says.')}><Icon name="ai" />Rewrite it this way</button>
            <small className="note">One request to the writer. Until then the script stays as it is.</small>
          </div>
        </Asking>
      )}
      <h2>{script.characters.length ? 'Characters' : 'Who speaks'}</h2>
      <ul className="script-cast">
        {script.characters.map((c) => {
          const edit = (patch: Partial<typeof c>, merge: string) =>
            change((s) => ({ ...s, characters: s.characters.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }), `${c.id}-${merge}`);
          const copy = copyFor(project, c.id);
          const from = copy?.kind === 'character' ? copy : undefined;
          const { look } = from ?? c;
          return (
            <li key={c.id}>
              <i className="face" style={{ background: `linear-gradient(${look.hairStyle === 'bald' ? look.skin : look.hair} 34%, ${look.skin} 0 70%, ${look.top} 0)` } as CSSProperties} />
              <input type="text" aria-label="Name" maxLength={80} value={c.name} onChange={(e) => edit({ name: e.target.value }, 'name')} />
              <InScript open={open} project={project} library={library} id={c.id} kind="character" name={c.name}>
                {!from && <Lines label={`About ${c.name}`} max={500} value={c.about} onChange={(about) => edit({ about }, 'about')} />}
                {from ? <Wears name={c.name} wears={from.wears ?? {}} onChange={(wears, merge) => open.update((p) => dress(p, c.id, wears), `${c.id}-${merge}`)} />
                  : <Wears name={c.name} wears={c.wears ?? {}} onChange={(wears, merge) => edit({ wears }, merge)} />}
              </InScript>
            </li>
          );
        })}
        {script.narrator && (
          <li>
            <Icon name="narrator" />
            <input type="text" aria-label="Name of the narrator" maxLength={80} value={script.narrator.name} onChange={(e) => { const name = e.target.value; change((s) => ({ ...s, narrator: { ...s.narrator!, name } }), 'narrator-name'); }} />
            <Lines label="How the narrator sounds" max={500} value={script.narrator.about} onChange={(about) => change((s) => ({ ...s, narrator: { ...s.narrator!, about } }), 'narrator-about')} />
          </li>
        )}
      </ul>
      {script.scenes.map((scene, i) => (
        <section key={scene.id} className="script-scene">
          <header>
            <b>{i + 1}</b>
            <input
              type="text" aria-label="Scene title" maxLength={200} value={scene.title}
              onChange={(e) => { const title = e.target.value; changeScene(scene.id, (s) => ({ ...s, title }), `${scene.id}-title`); }}
            />
            <button
              className="quiet" disabled={script.scenes.length === 1} aria-label={`Delete scene ${i + 1}`} title="Delete this scene"
              onClick={() => change((s) => ({ ...s, scenes: s.scenes.filter((x) => x.id !== scene.id), items: s.items?.map((x) => ({ ...x, scenes: x.scenes.filter((id) => id !== scene.id) })) }))}
            >
              <Icon name="trash" />
            </button>
          </header>
          {scene.placeId && script.places ? (
            <label className="scene-place">
              <span>Set in</span>
              <select value={scene.placeId} onChange={(e) => { const id = e.target.value; change((s) => setScenePlace(s, scene.id, id || null)); }}>
                {script.places.map((x) => <option key={x.id} value={x.id}>{x.name || 'No name'}</option>)}
                <option value="">A new place…</option>
              </select>
            </label>
          ) : <Lines label="Place" max={1000} value={scene.place} onChange={(place) => change((s) => describePlace(s, scene.id, place), `${scene.id}-place`)} />}
          <ul>
            {scene.lines.map((line) => {
              const edit = (patch: Partial<typeof line>, merge?: string) => changeScene(scene.id, (s) => (
                { ...s, lines: s.lines.map((l) => (l.id === line.id ? { ...l, ...patch } : l)) }), merge && `${line.id}-${merge}`);
              return (
                <li key={line.id}>
                  <select aria-label="Who says it" value={line.elementId} onChange={(e) => edit({ elementId: e.target.value })}>
                    {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                  <Lines label="Line" max={2000} value={line.text} onChange={(text) => edit({ text }, 'text')} />
                  <button
                    className="quiet" aria-label="Delete this line" title="Delete this line"
                    onClick={() => changeScene(scene.id, (s) => ({ ...s, lines: s.lines.filter((l) => l.id !== line.id) }))}
                  >
                    <Icon name="close" />
                  </button>
                  <Behind project={project} facts={facts} ids={line.facts} text={line.text} />
                </li>
              );
            })}
          </ul>
          <button
            className="quiet"
            onClick={() => changeScene(scene.id, (s) => {
              const last = s.lines.at(-1)?.elementId;
              const next = speakers.find((c) => c.id !== last) ?? speakers[0];
              return next ? { ...s, lines: [...s.lines, { id: newId(), elementId: next.id, text: '' }] } : s;
            })}
          >
            <Icon name="plus" />Add a line
          </button>
        </section>
      ))}
      <div className="buttons">
        <button
          onClick={() => change((s) => {
            const last = s.scenes.at(-1);
            return { ...s, scenes: [...s.scenes, { id: newId(), title: `Scene ${s.scenes.length + 1}`, place: last?.place ?? '', ...(last?.placeId ? { placeId: last.placeId } : {}), lines: [] }] };
          })}
        >
          <Icon name="plus" />Add a scene
        </button>
      </div>

      <ArtGuide open={open} project={project} ai={ai} />
      {script.places && <Places open={open} project={project} library={library} script={script} change={change} />}
      {script.items ? <Items open={open} project={project} ai={ai} library={library} script={script} items={script.items} facts={facts} change={change} />
        : <section className="script-items"><h2>Things, pictures and words on screen</h2><FindThings open={open} project={project} ai={ai} /></section>}

      <Asking open={open} task="script" busy="Rewriting the script…">
        <form className="ask" onSubmit={(e) => { e.preventDefault(); void rewrite(note).then((ok) => { if (ok) setNote(''); }); }}>
          <Field label="Or ask the writer to change it">
            <input type="text" maxLength={2000} value={note} dir="auto" placeholder="Make the ending funnier" onChange={(e) => setNote(e.target.value)} />
          </Field>
          <button disabled={!note.trim()}><Icon name="ai" />Rewrite</button>
          <Who ai={ai} project={project} job="writer" />
        </form>
      </Asking>
      <footer>
        <button className="primary" disabled={!ready} onClick={onDone}>{staged ? 'Go on to the models' : 'Approve and choose models'}</button>
        <small>{staged ? 'To use a changed script, make the storyboard again there.' : 'The studio looks at what this script needs and suggests a model for each job. Free.'}</small>
      </footer>
    </div>
  );
}

/** What the idea asks to see and the script does not have. */
function LeftOut({ script, change }: { script: Script; change: Change }) {
  const missing = leftOut(script);
  if (missing.length === 0) return null;
  return (
    <section className="missing">
      <h2>You asked for {missing.length === 1 ? 'this, but it is' : 'these, but they are'} not in the script</h2>
      <ul>
        {missing.map((what) => (
          <li key={what}>
            <b>{what}</b>
            <span className="buttons">
              <button onClick={() => change((s) => addAsked(s, what, 'picture', newId()))} title={KIND_NOTES.picture}>Add as a picture</button>
              <button onClick={() => change((s) => addAsked(s, what, 'thing', newId()))} title={KIND_NOTES.thing}>Add as a thing</button>
              <button onClick={() => change((s) => forgetAsked(s, what))}>Not needed</button>
            </span>
          </li>
        ))}
      </ul>
      <p className="note">To have it spoken about as well, ask the writer to change the script below.</p>
    </section>
  );
}

type Wearing = NonNullable<Script['characters'][number]['wears']>;
const CLOTHES = { top: ['Special clothes', 'A white doctor’s coat over a blue shirt'], hat: ['Hat', 'A golden crown with red stones'] } as const;
/** Clothes that say who someone is. Each is drawn for them, with one request. */
function Wears({ name, wears, onChange }: { name: string; wears: Wearing; onChange: (wears: Wearing, merge: string) => void }) {
  const slots = Object.keys(CLOTHES) as (keyof typeof CLOTHES)[];
  return (
    <div className="wears">
      {slots.map((slot) => {
        const [label, example] = CLOTHES[slot];
        const { [slot]: words, ...rest } = wears;
        return words === undefined
          ? <button key={slot} className="quiet" title="Drawn by AI, with one request" onClick={() => onChange({ ...wears, [slot]: '' }, slot)}><Icon name="plus" />{label}</button>
          : (
            <span key={slot}>
              <small>{label}</small>
              <Lines label={`${label} of ${name}`} max={300} value={words} placeholder={example} onChange={(next) => onChange({ ...wears, [slot]: next }, slot)} />
              <button className="quiet" aria-label={`No ${label.toLowerCase()}`} title="Remove" onClick={() => onChange(rest, `${slot}-off`)}><Icon name="close" /></button>
            </span>
          );
      })}
    </div>
  );
}

/** The facts a line rests on, and a warning when a number in it is in none of them. */
function Behind({ project, facts, ids, text }: { project: Project; facts: Fact[]; ids: string[] | undefined; text: string }) {
  if (facts.length === 0) {
    // The user has said that it is made up.
    if (project.story?.real === false || !givesAmount(text)) return null;
    return <div className="behind"><small className={isReal(project) ? 'bad' : ''}>No source for this{isReal(project) ? '. Check the number, or change the words.' : ', which is fine if it is made up.'}</small></div>;
  }
  const used = facts.filter((f) => ids?.includes(f.id));
  const doubts = unsupportedNumbers(text, ids, facts);
  if (used.length === 0 && doubts.length === 0) return null;
  return (
    <div className="behind">
      {used.map((f) => <small key={f.id}><Icon name="link" /><span>{f.text} <Source fact={f} /></span></small>)}
      {doubts.length > 0 && <small className="bad">{doubts.join(' and ')} {doubts.length === 1 ? 'is' : 'are'} not in {used.length ? 'the fact behind this' : 'any fact given for this'}. Check it, or change the words.</small>}
    </div>
  );
}

/** For scripts written before things were part of them. */
export function FindThings({ open, project, ai }: StepProps) {
  return (
    <Asking open={open} task="items" busy="Looking for things in the script…">
      <div className="find-things">
        <p className="note">This script does not say yet which things, pictures and words should be seen. The writer can look for them. The lines stay exactly as they are.</p>
        <div className="buttons"><button onClick={() => void findItems(open)}><Icon name="ai" />Find things in this script</button></div>
        <Who ai={ai} project={project} job="writer" />
      </div>
    </Asking>
  );
}

const KIND_NOTES = { thing: 'A thing in the scene', picture: 'A picture that fills the frame', text: 'Words on screen' } as const;

function Items({ open, project, ai, library, script, items, facts, change }: StepProps & { library: LibraryEntry[]; script: Script; items: ScriptItem[]; facts: Fact[]; change: Change }) {
  const edit = (id: string, to: Partial<ScriptItem>, merge?: string) => change((s) => ({ ...s, items: s.items?.map((x) => (x.id === id ? { ...x, ...to } : x)) }), merge && `${id}-${merge}`);
  const prices = useArtPrices(project, ai);
  const waiting = thingsToMake(project);
  const add = (kind: ScriptItem['kind']) => change((s) => ({
    ...s,
    items: [...s.items ?? [], { id: newId(), kind, name: '', about: '', scenes: s.scenes.length === 1 ? [s.scenes[0].id] : [], ...(kind === 'thing' ? { height: 0.5 } : kind === 'text' ? { style: 'title' as const } : {}) }],
  }));
  return (
    <section className="script-items">
      <h2>Things, pictures and words on screen</h2>
      <p className="note">What we see besides people and places. Each thing and picture is made once and can be used in every scene. Words cost nothing.</p>
      <ul>
        {items.map((x) => {
          const thing = waiting.find((t) => t.id === x.id);
          const copy = copyFor(project, x.id);
          return (
          <li key={x.id}>
            <span title={KIND_NOTES[x.kind]}><Icon name={KINDS[x.kind].icon} /></span>
            <div>
              <input
                type="text" dir="auto" maxLength={x.kind === 'text' ? 300 : 80} aria-label={x.kind === 'text' ? 'Words on screen' : `Name of the ${x.kind}`} value={x.name}
                placeholder={x.kind === 'text' ? 'The words to show' : x.kind === 'thing' ? 'Throne' : 'The battle'} onChange={(e) => edit(x.id, { name: e.target.value }, 'name')}
              />
              {x.kind !== 'text' && (
                <InScript open={open} project={project} library={library} id={x.id} kind={x.kind} name={x.name}>
                  <Lines label={`What ${x.name || 'it'} looks like`} max={1000} value={x.about} placeholder="What it looks like" onChange={(about) => edit(x.id, { about }, 'about')} />
                </InScript>
              )}
              <div className="item-more">
                <span role="group" aria-label={`Scenes with ${x.name || 'this'}`}>
                  In scene
                  {script.scenes.map((s, i) => {
                    const here = x.scenes.includes(s.id);
                    return (
                      <button key={s.id} className={here ? 'chosen' : ''} aria-pressed={here} title={s.title} onClick={() => edit(x.id, { scenes: here ? x.scenes.filter((id) => id !== s.id) : [...x.scenes, s.id] })}>{i + 1}</button>
                    );
                  })}
                </span>
                {x.kind === 'thing' && !copy && (
                  <label>
                    Height
                    <input type="number" min={5} max={260} step={5} value={Math.round((x.height ?? 0.5) * 100)} onChange={(e) => { const v = e.target.valueAsNumber; if (v >= 2) edit(x.id, { height: Math.min(2.6, v / 100) }, 'height'); }} />
                    % of an adult
                  </label>
                )}
                {x.kind === 'thing' && !copy && <ThingViewChoice value={x} onChange={(view) => edit(x.id, { view })} />}
                {thing && <ArtButtons open={open} project={project} thing={thing} prices={prices} />}
              </div>
              {(x.kind === 'text' || !!x.facts?.length) && <Behind project={project} facts={facts} ids={x.facts} text={x.kind === 'text' ? x.name : ''} />}
            </div>
            <button className="quiet" aria-label={`Delete ${x.name || 'this'}`} title="Delete" onClick={() => change((s) => ({ ...s, items: s.items?.filter((y) => y.id !== x.id) }))}><Icon name="close" /></button>
          </li>
          );
        })}
      </ul>
      <div className="buttons">
        {(['thing', 'picture', 'text'] as const).map((kind) => (
          <button key={kind} title={KIND_NOTES[kind]} onClick={() => add(kind)}><Icon name={KINDS[kind].icon} />Add {kind === 'text' ? 'words' : `a ${kind}`}</button>
        ))}
      </div>
    </section>
  );
}

function Places({ open, project, library, script, change }: Omit<StepProps, 'ai'> & { library: LibraryEntry[]; script: Script; change: Change }) {
  const used = script.places!.filter((x) => script.scenes.some((s) => s.placeId === x.id));
  const edit = (id: string, to: Partial<ScriptPlace>, merge?: string) => change((s) => ({
    ...s,
    places: s.places?.map((x) => (x.id === id ? { ...x, ...to } : x)),
    ...(to.about === undefined ? {} : { scenes: s.scenes.map((x) => (x.placeId === id ? { ...x, place: to.about! } : x)) }),
  }), merge && `${id}-${merge}`);
  return (
    <section className="script-places">
      <h2>Places</h2>
      <ul>
        {used.map((x) => {
          const setPieces = (pieces: ScriptPlace['pieces']) => edit(x.id, { pieces });
          /** The same piece in another place is the same thing, so it changes there too. */
          const editPiece = (id: string, to: { name?: string; about?: string }, merge: string) => change((s) => ({
            ...s, places: s.places?.map((y) => ({ ...y, pieces: y.pieces.map((z) => (z.id === id ? { ...z, ...to } : z)) })), items: s.items?.map((y) => (y.id === id ? { ...y, ...to } : y)),
          }), `${id}-${merge}`);
          const more = x.pieces.filter((piece) => piece.name.trim()).length;
          return (
            <li key={x.id}>
              <input type="text" aria-label="Name of the place" maxLength={80} value={x.name} onChange={(e) => edit(x.id, { name: e.target.value }, 'name')} />
              <InScript open={open} project={project} library={library} id={x.id} kind="place" name={x.name}>
                <Lines label={`What ${x.name} looks like`} max={1000} value={x.about} placeholder="What the place looks like, without people" onChange={(about) => edit(x.id, { about }, 'about')} />
                <SightFields value={x} name={x.name} onChange={(to, merge) => edit(x.id, to, merge)} />
                <div className="ways" role="group" aria-label={`How ${x.name} is made`}>
                  <button className={x.way === 'picture' ? 'chosen' : ''} aria-pressed={x.way === 'picture'} onClick={() => edit(x.id, { way: 'picture' })}><b>One picture</b><small>1 picture to make. Everything in it matches.</small></button>
                  <button className={x.way === 'pieces' ? 'chosen' : ''} aria-pressed={x.way === 'pieces'} onClick={() => edit(x.id, { way: 'pieces' })}>
                    <b>Built from elements</b><small>{plural(1 + more, 'picture')} to make. The pieces stand in front of the painting, and people can pass behind them.</small>
                  </button>
                </div>
                {x.why && <small className="note">The writer’s reason: {x.why}</small>}
                {x.way === 'pieces' && (
                  <ul className="pieces">
                    {x.pieces.map((piece) => (
                      <li key={piece.id}>
                        <input type="text" aria-label="Name of the piece" maxLength={80} value={piece.name} placeholder="Palm tree" onChange={(e) => editPiece(piece.id, { name: e.target.value }, 'name')} />
                        <InScript open={open} project={project} library={library} id={piece.id} kind="thing" name={piece.name}>
                          <Lines label={`What ${piece.name || 'it'} looks like`} max={1000} value={piece.about} placeholder="What it looks like" onChange={(about) => editPiece(piece.id, { about }, 'about')} />
                        </InScript>
                        <button className="quiet" aria-label={`Delete ${piece.name || 'this piece'}`} title="Delete" onClick={() => setPieces(x.pieces.filter((y) => y.id !== piece.id))}><Icon name="close" /></button>
                      </li>
                    ))}
                    <li><button className="quiet" disabled={x.pieces.length >= 8} onClick={() => setPieces([...x.pieces, { id: newId(), name: '', about: '', height: 1 }])}><Icon name="plus" />Add a piece</button></li>
                  </ul>
                )}
              </InScript>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
