import { Asking, isDemo, Who } from '../ai/Asking';
import { WithModel } from '../ai/ChooseModel';
import { choiceFor } from '../ai/choices';
import { useModels } from '../ai/store';
import { useTask } from '../ai/tasks';
import { findFacts, writeScript } from '../ai/work';
import { usedFacts } from '../document/facts';
import type { Fact, Project } from '../document/schema';
import { setStory } from '../document/storyboard';
import { newId } from '../document/templates';
import { Field } from '../editor/fields';
import { Icon } from '../Icon';
import { Lines, plural, type StepProps } from './parts';

const factsOf = (p: Project) => p.story?.facts ?? { notes: '', list: [] };

/** Where a fact comes from, so that it can be checked. */
export function Source({ fact }: { fact: Fact }) {
  if (fact.source) return <a href={fact.source.url} target="_blank" rel="noreferrer noopener" title={fact.source.url}>{fact.source.title || fact.source.url}</a>;
  if (fact.from === 'notes') return <>From your notes</>;
  if (fact.from === 'you') return <>Added by you</>;
  return <span className="bad">No source given. Check it before you use it.</span>;
}

/** Facts first: from the user's notes, the web, or both. Nothing is written until they are approved. */
export function FactsStep({ open, project, ai, language, onDone }: StepProps & { language: string; onDone: () => void }) {
  const { notes, list } = factsOf(project);
  const change = (fn: (facts: Fact[]) => Fact[], merge?: string) =>
    open.update((p) => setStory(p, { facts: { ...factsOf(p), list: fn(factsOf(p).list) } }), merge);
  const used = usedFacts(project).length;
  const written = project.story!.script !== null;
  const busy = !!useTask(open, 'script')?.running;
  return (
    <div className="step narrow">
      <h1>Find the facts</h1>
      <p className="note">The writer may only use what you approve here, and the script shows which fact is behind each line.</p>
      <Field label="Your notes, if you have any">
        <textarea
          rows={5} maxLength={20_000} dir="auto" value={notes} placeholder="Paste text from a book, a website or your own knowledge."
          onChange={(e) => { const next = e.target.value; open.update((p) => setStory(p, { facts: { ...factsOf(p), notes: next } }), 'notes'); }}
        />
      </Field>
      <WithModel open={open} project={project} ai={ai} job="researcher">
        <Ask open={open} project={project} ai={ai} notes={notes} again={list.some((f) => f.from !== 'you')} />
      </WithModel>
      {list.length > 0 && (
        <section className="facts">
          <h2>Facts</h2>
          <p className="note">Untick what you do not want, and correct what is wrong. Numbers and names deserve a second look.</p>
          <ul>
            {list.map((fact) => {
              const edit = (to: Partial<Fact>, merge?: string) => change((all) => all.map((f) => (f.id === fact.id ? { ...f, ...to } : f)), merge && `${fact.id}-${merge}`);
              return (
                <li key={fact.id} className={fact.use ? '' : 'unused'}>
                  <input type="checkbox" aria-label={`Use: ${fact.text}`} checked={fact.use} onChange={(e) => edit({ use: e.target.checked })} />
                  <div>
                    <Lines label="Fact" max={600} value={fact.text} placeholder="One fact in one sentence" onChange={(text) => edit({ text }, 'text')} />
                    <small><Source fact={fact} /></small>
                  </div>
                  <button className="quiet" aria-label="Delete this fact" title="Delete this fact" onClick={() => change((all) => all.filter((f) => f.id !== fact.id))}><Icon name="close" /></button>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      <div className="buttons">
        <button onClick={() => change((all) => [...all, { id: newId(), text: '', from: 'you', use: true }])} disabled={list.length >= 100}><Icon name="plus" />Add a fact yourself</button>
      </div>
      <Asking open={open} task="script" busy="Writing the script…">
        <footer>
          <button className={used ? 'primary' : ''} disabled={busy} onClick={async () => { if (await writeScript(open, language, null)) onDone(); }}>
            {used ? `Approve ${plural(used, 'fact')} and write the script` : 'Write the script without facts'}
          </button>
          {written && <button onClick={onDone}>Keep the script I have</button>}
          <Who ai={ai} project={project} job="writer" />
          {used === 0 && <p className="note">Without facts, the writer goes by what the model remembers, which can be wrong.</p>}
        </footer>
      </Asking>
    </div>
  );
}

function Ask({ open, project, ai, notes, again }: StepProps & { notes: string; again: boolean }) {
  const choice = choiceFor(project, 'researcher');
  const connection = ai.connections.find((c) => c.id === choice.connection);
  const provider = ai.providers.find((x) => x.id === connection?.provider);
  const { value: models } = useModels(connection?.id, 'text');
  const model = models?.find((m) => m.id === choice.model);
  const demo = isDemo(ai, choice.connection);
  const canSearch = demo || (!!provider?.searches && model?.search !== false);
  const hasNotes = !!notes.trim();
  return (
    <Asking open={open} task="facts" busy="Finding facts…">
      <div className="find-facts">
        <div className="buttons">
          {canSearch && <button className={again ? '' : 'primary'} onClick={() => void findFacts(open, true)}><Icon name="ai" />{hasNotes ? 'Search the web and use my notes' : 'Search the web'}</button>}
          <button className={canSearch || again ? '' : 'primary'} disabled={!hasNotes} onClick={() => void findFacts(open, false)}><Icon name="ai" />{canSearch ? 'Use only my notes' : 'Sort my notes into facts'}</button>
        </div>
        {again && <p className="note">This replaces the facts below, except those you added yourself.</p>}
        {!canSearch && (
          <p className="note">
            {provider?.searches ? `${model?.name ?? 'This model'} cannot use web search.` : `${connection?.label ?? 'This service'} cannot search the web here. ${provider?.noSearch ?? ''}`} Paste notes, or choose a model from a service that can, such as OpenRouter.
          </p>
        )}
        {demo ? <p className="note">The demo does not search. It always finds the same facts about Sigiriya, with made-up sources.</p>
          : canSearch && <p className="note">A search is two requests, and your service also charges for looking things up.</p>}
        <Who ai={ai} project={project} job="researcher" />
      </div>
    </Asking>
  );
}
