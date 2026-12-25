import { useEffect, useRef, useState } from 'react';
import { AiSettings } from '../ai/AiSettings';
import { Asking, Who } from '../ai/Asking';
import { chooseModels } from '../ai/choices';
import { languageOptions } from '../ai/languages';
import { OpenModels } from '../ai/ChooseModel';
import { Models, ModelsDialog, useWriter, WriterChoice } from '../ai/Models';
import { useAi } from '../ai/store';
import { requestSummary, useMissing } from '../ai/Making';
import { make } from '../ai/queue';
import { type Item, makeStoryboard, writeScript } from '../ai/work';
import { rememberWriter } from '../api';
import { isReal } from '../document/facts';
import type { AiJob, Project, Telling } from '../document/schema';
import { setStory } from '../document/storyboard';
import { Choice, Field } from '../editor/fields';
import { TELLING_LABELS } from '../editor/labels';
import { Icon } from '../Icon';
import { type OpenProject, SAVE_LABEL, useOpenProject } from '../projectStore';
import { FactsStep } from './Facts';
import { plural, type StepProps } from './parts';
import { ScriptStep } from './Script';
import { Storyboard } from './Storyboard';
import { VoicesAndArt } from './VoicesAndArt';

const ALL_STEPS = [['idea', 'Idea'], ['facts', 'Facts'], ['script', 'Script'], ['models', 'Models'], ['storyboard', 'Storyboard'], ['voices', 'Voices and art']] as const;
type Step = (typeof ALL_STEPS)[number][0];
/** Only something real needs facts. */
const stepsFor = (project: Project) => ALL_STEPS.filter(([key]) => key !== 'facts' || isReal(project));
const TONES = ['Funny', 'Heartwarming', 'Silly', 'Dramatic', 'Mysterious', 'Educational', 'Calm bedtime story'];
const LENGTHS: [string, string][] = [['15', '15 seconds'], ['30', '30 seconds'], ['45', '45 seconds'], ['60', '1 minute'], ['90', '1½ minutes'], ['120', '2 minutes']];

/** From an idea to a finished cartoon, one approved step at a time. */
export function Story({ open, onClose, onEdit }: { open: OpenProject; onClose: () => void; onEdit: () => void }) {
  const { project, save, canUndo, canRedo } = useOpenProject(open);
  const { value: ai, error } = useAi();
  const [showing, setShowing] = useState<'services' | 'models' | AiJob | null>(null);
  const story = project.story!;
  const steps = stepsFor(project);
  const atStep = (step: Step) => steps.findIndex(([key]) => key === step);
  const reached = story.step === 'done' ? steps.length - 1 : Math.max(0, atStep(story.step));
  const [wanted, setWanted] = useState<Step>(steps[reached][0]);
  // Undoing a step also takes you back to the one before.
  const at = Math.min(Math.max(0, atStep(wanted)), reached);
  const go = setWanted;
  const [language, setLanguage] = useState(project.languages[0]);
  useEffect(() => { scrollTo(0, 0); }, [steps[at][0]]);

  const step = { open, project, ai: ai! };
  // On a phone the bar is wider than the screen.
  const bar = useRef<HTMLOListElement>(null);
  useEffect(() => {
    const [ol, li] = [bar.current, bar.current?.children[at] as HTMLElement | undefined];
    if (ol && li) ol.scrollLeft = li.offsetLeft - ol.offsetLeft - (ol.clientWidth - li.clientWidth) / 2;
  }, [at]);
  return (
    <OpenModels value={(job) => setShowing(job ?? 'models')}>
    <main className="story">
      <header className="top">
        <button className="quiet" onClick={onClose} title="All cartoons" aria-label="All cartoons"><Icon name="back" /></button>
        <b className="name">{project.name}</b>
        <span className={save.kind === 'error' ? 'bad' : 'size'} role="status">{SAVE_LABEL[save.kind]}</span>
        <button className="quiet" onClick={() => open.undo()} disabled={!canUndo} aria-label="Undo" title="Undo"><Icon name="undo" /></button>
        <button className="quiet" onClick={() => open.redo()} disabled={!canRedo} aria-label="Redo" title="Redo"><Icon name="redo" /></button>
        <button className="quiet" onClick={() => setShowing('services')}><Icon name="ai" />AI services</button>
      </header>
      <nav aria-label="Steps">
        <ol className="steps" ref={bar}>
          {steps.map(([key, label], i) => (
            <li key={key}>
              <button aria-current={i === at ? 'step' : undefined} disabled={i > reached} onClick={() => go(key)}><i>{i + 1}</i>{label}</button>
            </li>
          ))}
          <li>
            <button disabled={reached < atStep('voices')} onClick={onEdit} title={reached < atStep('voices') ? 'Approve a storyboard first' : 'Open the timeline'}><i>{steps.length + 1}</i>Edit</button>
          </li>
        </ol>
      </nav>
      {save.kind === 'error' && <p className="bad" role="alert">{save.message}</p>}
      {error && <p className="bad" role="alert">{error}</p>}
      {ai && at === 0 && (
        <Idea
          {...step} language={language} setLanguage={setLanguage} onServices={() => setShowing('services')} onDone={() => go('script')}
          onFacts={() => {
            if (story.step === 'idea') open.update((p) => ({ ...setStory(p, { step: 'facts' }), languages: [language], activeLanguage: language }));
            go('facts');
          }}
        />
      )}
      {ai && at === atStep('facts') && <FactsStep {...step} language={language} onDone={() => go('script')} />}
      {ai && at === atStep('script') && story.script && <ScriptStep {...step} script={story.script} onFacts={() => go('facts')} onDone={() => {
        if (story.step === 'script') open.update((p) => setStory(p, { step: 'models' }));
        go('models');
      }} />}
      {ai && at === atStep('models') && <ModelsStep {...step} onServices={() => setShowing('services')} onDone={() => go('storyboard')} />}
      {ai && at === atStep('storyboard') && (
        <Storyboard
          {...step}
          onDone={() => {
            if (story.step === 'storyboard') open.update((p) => setStory(p, { step: 'voices' }));
            go('voices');
          }}
        />
      )}
      {ai && at === atStep('voices') && (
        <div className="step">
          <h1>Give it voices and art</h1>
          <VoicesAndArt {...step} />
          <ToTimeline open={open} project={project} ai={step.ai} onOpen={() => {
            if (story.step !== 'done') open.update((p) => setStory(p, { step: 'done' }));
            onEdit();
          }} />
        </div>
      )}
      {showing === 'services' && <AiSettings onClose={() => setShowing(null)} />}
      {showing && showing !== 'services' && <ModelsDialog open={open} project={project} job={showing === 'models' ? undefined : showing} onClose={() => setShowing(null)} />}
    </main>
    </OpenModels>
  );
}

/** The way on from voices and art. It says so first if something is still missing. */
function ToTimeline({ open, project, ai, onOpen }: StepProps & { onOpen: () => void }) {
  const missing = useMissing(open, project);
  const count = (kind: Item['kind']) => missing.filter((item) => item.kind === kind).length;
  const parts = [[count('voice'), 'voice'], [count('picture'), 'background'], [count('element'), 'thing or picture'], [count('clothes'), 'hat or top']] as const;
  const { missing: unknown, undecided } = requestSummary(project, ai, missing);
  const total = missing.length;
  return (
    <footer>
      {total > 0 && (
        <p className="still">
          <b>{parts.filter(([n]) => n > 0).map(([n, what]) => (what.includes(' or ') && n > 1 ? `${n} ${what.replace(' or ', 's or ')}s` : plural(n, what))).join(', ').replace(/, (?=[^,]*$)/, ' and ')} {total === 1 ? 'is' : 'are'} still missing.</b>
          <small>Lines without a voice are silent, and things not made yet show as labelled boxes.</small>
        </p>
      )}
      {total > 0 && <button className="primary" disabled={unknown || !!undecided} onClick={() => make(open, missing)}><Icon name="ai" />Make {total === 1 ? 'it' : 'them'}</button>}
      <button className={total > 0 ? '' : 'primary'} onClick={onOpen}>{total > 0 ? 'Open the timeline anyway' : 'Open in the timeline'}</button>
      {total === 0 && <small>There you can fine-tune everything and export the video. Whatever is still being made goes on.</small>}
    </footer>
  );
}

// --- Idea --------------------------------------------------------------------

function Idea({ open, project, ai, language, setLanguage, onServices, onFacts, onDone }: StepProps & {
  language: string; setLanguage: (language: string) => void; onServices: () => void; onFacts: () => void; onDone: () => void;
}) {
  const story = project.story!;
  const real = isReal(project);
  const written = story.script !== null;
  const { choice, settled } = useWriter(project, ai);
  const start = async () => {
    if (!project.ai?.writer) {
      open.update((p) => chooseModels(p, { writer: choice }));
      void rememberWriter(choice).catch(() => {});
    }
    if (real) return onFacts();
    if (await writeScript(open, language, null)) onDone();
  };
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
        <Choice
          label="How it is told" value={story.telling ?? ''} options={[['', 'Let the writer decide'], ...Object.entries(TELLING_LABELS)]}
          onChange={(telling) => open.update((p) => setStory(p, { telling: (telling || undefined) as Telling | undefined }))}
        />
        <Choice label="Language" value={language} options={languageOptions(project.languages)} onChange={setLanguage} />
      </div>
      <p className="note">Pick the language to write in. You can add others once the lines are ready.</p>
      <label className="real">
        <input type="checkbox" checked={real} onChange={(e) => { const next = e.target.checked; open.update((p) => setStory(p, { real: next })); }} />
        <span>
          <b>This is about something real</b>
          <small>A person, a place, history, how something works. You collect and check facts first, from your notes, the web or both, and the writer keeps to them.</small>
        </span>
      </label>
      <WriterChoice open={open} project={project} ai={ai} onServices={onServices} />
      <Asking open={open} task="script" busy="Writing the script…">
        <footer>
          <button className="primary" disabled={!project.brief.trim() || !settled}>{real ? story.facts?.list.length ? 'Next: check the facts' : 'Next: find the facts' : written ? 'Write a new script' : 'Write the script'}</button>
          {written && <button type="button" onClick={onDone}>Keep the script I have</button>}
        </footer>
      </Asking>
    </form>
  );
}

// --- Models ------------------------------------------------------------------

function ModelsStep({ open, project, ai, onServices, onDone }: StepProps & { onServices: () => void; onDone: () => void }) {
  const staged = project.story!.step !== 'models' && project.story!.step !== 'script';
  // With nothing but the demo there is nothing to choose, so it can go straight on.
  const waiting = !project.ai?.director && ai.connections.some((c) => !c.builtIn);
  return (
    <div className="step narrow">
      <h1>Choose the models</h1>
      <p className="note">Suggested for what this script needs. They are for this cartoon only, and you can change them at any time.</p>
      <Models open={open} project={project} ai={ai} onServices={onServices} />
      <Asking open={open} task="storyboard" busy="Planning the scenes…">
        <footer>
          <button className="primary" disabled={waiting} onClick={async () => { if (await makeStoryboard(open)) onDone(); }}>
            {staged ? 'Make the storyboard again' : 'Make the storyboard'}
          </button>
          {staged && <button onClick={onDone}>Keep the storyboard I have</button>}
          {waiting ? <small>Choose a director first.</small> : <Who ai={ai} project={project} job="director" />}
          {staged && <p className="note">Making it again replaces the scenes, along with changes made to them in the timeline. Undo brings them back.</p>}
        </footer>
      </Asking>
    </div>
  );
}
