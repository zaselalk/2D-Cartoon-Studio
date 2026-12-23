import { type CSSProperties, useEffect, useState } from 'react';
import { AiSettings } from '../ai/AiSettings';
import { Asking, Who } from '../ai/Asking';
import { languageName, languageOptions } from '../ai/languages';
import { useAi } from '../ai/store';
import type { AiState } from '../ai/types';
import { makeStoryboard, writeScript } from '../ai/work';
import { layoutProject } from '../document/layout';
import type { Project, Script } from '../document/schema';
import { scriptSeconds, setScript, setStory, spokenLines } from '../document/storyboard';
import { newId } from '../document/templates';
import { Choice, Field } from '../editor/fields';
import { ACTION_LABELS, EXPRESSION_LABELS, nameOf, SHOT_LABELS, silenceNote } from '../editor/labels';
import { Preview } from '../editor/Preview';
import { Icon } from '../Icon';
import { smallStage, snapshot } from '../pictures';
import { Player } from '../player';
import { formatOf } from '../project';
import { type OpenProject, SAVE_LABEL, useOpenProject } from '../projectStore';
import type { Stage } from '../stage';
import { VoicesAndArt } from './VoicesAndArt';

const STEPS = [['idea', 'Idea'], ['script', 'Script'], ['storyboard', 'Storyboard'], ['voices', 'Voices and art']] as const;
type Step = (typeof STEPS)[number][0];
const TONES = ['Funny', 'Heartwarming', 'Silly', 'Dramatic', 'Mysterious', 'Educational', 'Calm bedtime story'];
const LENGTHS: [string, string][] = [['15', '15 seconds'], ['30', '30 seconds'], ['45', '45 seconds'], ['60', '1 minute'], ['90', '1½ minutes'], ['120', '2 minutes']];

interface StepProps { open: OpenProject; project: Project; ai: AiState }

/** From an idea to a finished cartoon, one approved step at a time. */
export function Story({ open, onClose, onEdit }: { open: OpenProject; onClose: () => void; onEdit: () => void }) {
  const { project, save, canUndo, canRedo } = useOpenProject(open);
  const { value: ai, error } = useAi();
  const [showAi, setShowAi] = useState(false);
  const story = project.story!;
  const reached = story.step === 'done' ? STEPS.length - 1 : STEPS.findIndex(([key]) => key === story.step);
  const [wanted, setWanted] = useState(reached);
  // Undoing a step also takes you back to the one before.
  const at = Math.min(wanted, reached);
  const go = (step: Step) => setWanted(STEPS.findIndex(([key]) => key === step));
  useEffect(() => { scrollTo(0, 0); }, [at]);

  const step = { open, project, ai: ai! };
  return (
    <main className="story">
      <header className="top">
        <button className="quiet" onClick={onClose} title="All cartoons" aria-label="All cartoons"><Icon name="back" /></button>
        <b className="name">{project.name}</b>
        <span className={save.kind === 'error' ? 'bad' : 'size'} role="status">{SAVE_LABEL[save.kind]}</span>
        <button className="quiet" onClick={() => open.undo()} disabled={!canUndo} aria-label="Undo" title="Undo"><Icon name="undo" /></button>
        <button className="quiet" onClick={() => open.redo()} disabled={!canRedo} aria-label="Redo" title="Redo"><Icon name="redo" /></button>
        <button className="quiet" onClick={() => setShowAi(true)}><Icon name="ai" />AI settings</button>
      </header>
      <nav aria-label="Steps">
        <ol className="steps">
          {STEPS.map(([key, label], i) => (
            <li key={key}>
              <button aria-current={i === at ? 'step' : undefined} disabled={i > reached} onClick={() => setWanted(i)}><i>{i + 1}</i>{label}</button>
            </li>
          ))}
          <li>
            <button disabled={reached < 3} onClick={onEdit} title={reached < 3 ? 'Approve a storyboard first' : 'Open the timeline'}><i>5</i>Edit</button>
          </li>
        </ol>
      </nav>
      {save.kind === 'error' && <p className="bad" role="alert">{save.message}</p>}
      {error && <p className="bad" role="alert">{error}</p>}
      {ai && at === 0 && <Idea {...step} onDone={() => go('script')} />}
      {ai && at === 1 && story.script && <ScriptStep {...step} script={story.script} onDone={() => go('storyboard')} />}
      {ai && at === 2 && (
        <Storyboard
          {...step}
          onDone={() => {
            if (story.step === 'storyboard') open.update((p) => setStory(p, { step: 'voices' }));
            go('voices');
          }}
        />
      )}
      {ai && at === 3 && (
        <div className="step">
          <h1>Give it voices and backgrounds</h1>
          <VoicesAndArt {...step} />
          <footer>
            <button
              className="primary"
              onClick={() => {
                if (story.step !== 'done') open.update((p) => setStory(p, { step: 'done' }));
                onEdit();
              }}
            >
              Open in the timeline
            </button>
            <small>There you can fine-tune everything and export the video.</small>
          </footer>
        </div>
      )}
      {showAi && <AiSettings open={open} project={project} onClose={() => setShowAi(false)} />}
    </main>
  );
}

// --- Idea --------------------------------------------------------------------

function Idea({ open, project, ai, onDone }: StepProps & { onDone: () => void }) {
  const story = project.story!;
  const [language, setLanguage] = useState(project.languages[0]);
  const written = story.script !== null;
  const start = async () => { if (await writeScript(open, ai, language, null)) onDone(); };
  return (
    <form className="step narrow" onSubmit={(e) => { e.preventDefault(); void start(); }}>
      <h1>What is your cartoon about?</h1>
      <Field label="Idea">
        <textarea
          rows={5} maxLength={5000} required autoFocus value={project.brief} dir="auto"
          placeholder="A girl builds a robot that can only tell the truth, and it gets her into trouble with her grandpa."
          onChange={(e) => { const brief = e.target.value; open.update((p) => ({ ...p, brief }), 'brief'); }}
        />
      </Field>
      <div className="three">
        <Field label="Tone">
          <input
            type="text" list="tones" maxLength={200} value={story.tone}
            onChange={(e) => { const tone = e.target.value; open.update((p) => setStory(p, { tone }), 'tone'); }}
          />
          <datalist id="tones">{TONES.map((t) => <option key={t} value={t} />)}</datalist>
        </Field>
        <Choice label="Length" value={String(story.seconds)} options={LENGTHS} onChange={(s) => open.update((p) => setStory(p, { seconds: Number(s) }))} />
        <Choice label="Language" value={language} options={languageOptions(project.languages)} onChange={setLanguage} />
      </div>
      <p className="note">Pick the language to write in. You can add others once the lines are ready.</p>
      <Asking open={open} task="script" busy="Writing the script…">
        <footer>
          <button className="primary" disabled={!project.brief.trim()}>{written ? 'Write a new script' : 'Write the script'}</button>
          {written && <button type="button" onClick={onDone}>Keep the script I have</button>}
          <Who ai={ai} project={project} job="writer" />
        </footer>
      </Asking>
    </form>
  );
}

// --- Script ------------------------------------------------------------------

/** A text box as tall as its text. */
function Lines({ value, label, onChange, max }: { value: string; label: string; onChange: (value: string) => void; max: number }) {
  return <textarea className="grows" rows={1} dir="auto" maxLength={max} aria-label={label} value={value} onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))} />;
}

function ScriptStep({ open, project, ai, script, onDone }: StepProps & { script: Script; onDone: () => void }) {
  const [note, setNote] = useState('');
  const change = (fn: (s: Script) => Script, merge?: string) => open.update((p) => setScript(p, fn), merge);
  type ScriptScene = Script['scenes'][number];
  const changeScene = (id: string, fn: (s: ScriptScene) => ScriptScene, merge?: string) =>
    change((s) => ({ ...s, scenes: s.scenes.map((x) => (x.id === id ? fn(x) : x)) }), merge);
  const staged = project.story!.step !== 'script';
  const ready = script.scenes.some((s) => spokenLines(s).length > 0);
  const people = script.characters.map((c): [string, string] => [c.id, c.name]);
  return (
    <div className="step narrow">
      <h1>Read the script</h1>
      <p className="note">Change anything you like. About {Math.round(scriptSeconds(script))} seconds long, in {languageName(project.languages[0])}.</p>
      <h2>Characters</h2>
      <ul className="script-cast">
        {script.characters.map((c) => {
          const edit = (patch: Partial<typeof c>, merge: string) =>
            change((s) => ({ ...s, characters: s.characters.map((x) => (x.id === c.id ? { ...x, ...patch } : x)) }), `${c.id}-${merge}`);
          return (
            <li key={c.id}>
              <i className="face" style={{ background: `linear-gradient(${c.look.hairStyle === 'bald' ? c.look.skin : c.look.hair} 34%, ${c.look.skin} 0 70%, ${c.look.top} 0)` } as CSSProperties} />
              <input type="text" aria-label="Name" maxLength={80} value={c.name} onChange={(e) => edit({ name: e.target.value }, 'name')} />
              <Lines label={`About ${c.name}`} max={500} value={c.about} onChange={(about) => edit({ about }, 'about')} />
            </li>
          );
        })}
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
              onClick={() => change((s) => ({ ...s, scenes: s.scenes.filter((x) => x.id !== scene.id) }))}
            >
              <Icon name="trash" />
            </button>
          </header>
          <Lines label="Place" max={1000} value={scene.place} onChange={(place) => changeScene(scene.id, (s) => ({ ...s, place }), `${scene.id}-place`)} />
          <ul>
            {scene.lines.map((line) => {
              const edit = (patch: Partial<typeof line>, merge?: string) => changeScene(scene.id, (s) => (
                { ...s, lines: s.lines.map((l) => (l.id === line.id ? { ...l, ...patch } : l)) }), merge && `${line.id}-${merge}`);
              return (
                <li key={line.id}>
                  <select aria-label="Who says it" value={line.characterId} onChange={(e) => edit({ characterId: e.target.value })}>
                    {people.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
                  </select>
                  <Lines label="Line" max={2000} value={line.text} onChange={(text) => edit({ text }, 'text')} />
                  <button
                    className="quiet" aria-label="Delete this line" title="Delete this line"
                    onClick={() => changeScene(scene.id, (s) => ({ ...s, lines: s.lines.filter((l) => l.id !== line.id) }))}
                  >
                    <Icon name="close" />
                  </button>
                </li>
              );
            })}
          </ul>
          <button
            className="quiet"
            onClick={() => changeScene(scene.id, (s) => {
              const last = s.lines.at(-1)?.characterId;
              const next = script.characters.find((c) => c.id !== last) ?? script.characters[0];
              return { ...s, lines: [...s.lines, { id: newId(), characterId: next.id, text: '' }] };
            })}
          >
            <Icon name="plus" />Add a line
          </button>
        </section>
      ))}
      <div className="buttons">
        <button onClick={() => change((s) => ({ ...s, scenes: [...s.scenes, { id: newId(), title: `Scene ${s.scenes.length + 1}`, place: s.scenes.at(-1)?.place ?? '', lines: [] }] }))}>
          <Icon name="plus" />Add a scene
        </button>
      </div>

      <Asking open={open} task="script" busy="Rewriting the script…">
        <form className="ask" onSubmit={(e) => { e.preventDefault(); void writeScript(open, ai, project.languages[0], note).then((ok) => { if (ok) setNote(''); }); }}>
          <Field label="Or ask the writer to change it">
            <input type="text" maxLength={2000} value={note} dir="auto" placeholder="Make the ending funnier" onChange={(e) => setNote(e.target.value)} />
          </Field>
          <button disabled={!note.trim()}><Icon name="ai" />Rewrite</button>
          <Who ai={ai} project={project} job="writer" />
        </form>
      </Asking>
      <Asking open={open} task="storyboard" busy="Planning the scenes…">
        <footer>
          <button className="primary" disabled={!ready} onClick={async () => { if (await makeStoryboard(open, ai)) onDone(); }}>
            {staged ? 'Make the storyboard again' : 'Approve and make the storyboard'}
          </button>
          {staged && <button onClick={onDone}>Keep the storyboard I have</button>}
          <Who ai={ai} project={project} job="director" />
          {staged && <p className="note">Making it again replaces the scenes, along with changes made to them in the timeline. Undo brings them back.</p>}
        </footer>
      </Asking>
    </div>
  );
}

// --- Storyboard --------------------------------------------------------------

interface Moment { id: string; time: number }

/** A small picture of the cartoon at each moment, redrawn shortly after a change. */
function useFrames(project: Project, moments: Moment[]): Record<string, string> {
  const [frames, setFrames] = useState<Record<string, string>>({});
  const [stage, setStage] = useState<Stage | null>(null);
  const { shape } = project;
  useEffect(() => {
    let cancelled = false;
    let made: Stage | null = null;
    smallStage(shape).then((created) => {
      if (cancelled) return created.destroy();
      made = created;
      setStage(created);
    }, () => {});
    return () => { cancelled = true; made?.destroy(); setStage(null); };
  }, [shape]);
  useEffect(() => {
    if (!stage) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        await stage.setProject(project);
        if (!cancelled) setFrames(Object.fromEntries(moments.map(({ id, time }) => [id, snapshot(stage, time)])));
      } catch {
        // The words still tell the story without pictures.
      }
    }, 200);
    return () => { cancelled = true; clearTimeout(timer); };
    // The moments are worked out from the project.
  }, [stage, project]);
  return frames;
}

function Storyboard({ open, project, ai, onDone }: StepProps & { onDone: () => void }) {
  const [note, setNote] = useState('');
  const [problem, setProblem] = useState('');
  const [player] = useState(() => new Player(project, (e) => setProblem(e instanceof Error ? e.message : String(e))));
  useEffect(() => {
    const stop = open.subscribe(() => player.setProject(open.getState().project));
    return () => { stop(); player.dispose(); };
  }, [open, player]);

  const { scenes, duration } = layoutProject(project);
  const panels = scenes.map(({ scene, start, clips }) => ({
    scene,
    start,
    lines: clips.flatMap((placed) => {
      const { clip } = placed;
      if (clip.type !== 'dialogue') return [];
      // What happens around the line, in a few words.
      const during = clips.flatMap(({ clip: c, start: s }) => {
        if (c.type === 'dialogue' || c.type === 'sound' || s < placed.start - 0.05 || s >= placed.end) return [];
        if (c.type === 'camera') return [`${SHOT_LABELS[c.shot]} shot${c.target ? ` of ${nameOf(project, c.target)}` : ''}`];
        return [`${nameOf(project, c.characterId)}: ${(c.type === 'action' ? ACTION_LABELS[c.action] : EXPRESSION_LABELS[c.expression]).toLowerCase()}`];
      });
      return [{ clip, id: `${scene.id}/${clip.id}`, time: start + placed.start + Math.min(0.9, placed.duration / 2), from: start + placed.start, during }];
    }),
  }));
  const frames = useFrames(project, panels.flatMap((p) => p.lines));
  const { width, height } = formatOf(project);
  return (
    <div className="step board-step">
      <div className="board-main">
        <h1>Check the storyboard</h1>
        <p className="note">{duration.toFixed(0)} seconds in {scenes.length} {scenes.length === 1 ? 'scene' : 'scenes'}. Choose a picture to watch from there. {silenceNote(project)}</p>
        {panels.map(({ scene, lines }, i) => (
          <section key={scene.id}>
            <h2>{i + 1}. {scene.title}</h2>
            <ol className="frames">
              {lines.map(({ clip, id, from, during }) => (
                <li key={id}>
                  <button onClick={() => player.seek(from)}>
                    <span className="thumb" style={{ aspectRatio: `${width} / ${height}` }}>{frames[id] && <img src={frames[id]} alt="" />}</span>
                    <span className="about"><b>{nameOf(project, clip.characterId)}</b><span dir="auto">{clip.versions[project.activeLanguage]?.text}</span><small>{during.join(', ')}</small></span>
                  </button>
                </li>
              ))}
            </ol>
          </section>
        ))}
        <Asking open={open} task="storyboard" busy="Planning the scenes again…">
          <form className="ask" onSubmit={(e) => { e.preventDefault(); void makeStoryboard(open, ai, note).then((ok) => { if (ok) setNote(''); }); }}>
            <Field label="Or ask the director to do it differently">
              <input type="text" maxLength={2000} value={note} placeholder="More close-ups, and let them walk in together" onChange={(e) => setNote(e.target.value)} />
            </Field>
            <button disabled={!note.trim()}><Icon name="ai" />Plan again</button>
            <Who ai={ai} project={project} job="director" />
          </form>
          <footer>
            <button className="primary" onClick={onDone}>Approve the storyboard</button>
            <small>You can still move, add and change everything in the timeline.</small>
          </footer>
        </Asking>
      </div>
      <div className="board-preview">
        <Preview open={open} project={project} player={player} onSelect={() => {}} onProblem={setProblem} quiet />
        {problem && <p className="bad" role="alert">{problem}</p>}
      </div>
    </div>
  );
}
