/** Making and changing a thing's drawing with AI. Nothing replaces what is there until it is kept. */
import { type ReactNode, useState } from 'react';
import { Asking, isDemo, Who } from '../ai/Asking';
import { WithModel } from '../ai/ChooseModel';
import { choiceFor } from '../ai/choices';
import { artOf } from '../ai/needs';
import { type Proposal, proposalsOf, useProposal } from '../ai/proposals';
import { useAi } from '../ai/store';
import { assetSource, changeDrawing, drawTask, drawThing } from '../ai/work';
import { compareDrawings, type Drawing } from '../document/drawing';
import { keepDrawing, updateElement } from '../document/edit';
import type { ElementOf, Project } from '../document/schema';
import { DrawingView } from '../DrawingView';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { Color, Field } from './fields';
import { Section } from './Panel';

interface Props { open: OpenProject; project: Project; element: ElementOf<'thing'> }

/** `children` are the words it is drawn from. */
export function DrawingSettings({ open, project, element, children }: Props & { children: ReactNode }) {
  const { value: ai, error } = useAi();
  const [wish, setWish] = useState('');
  const proposal = useProposal(open, element.id);
  const { id, drawing, assetId, name, about } = element;
  if (proposal) return <Compare open={open} project={project} element={element} proposal={proposal} onDiscard={() => setWish(proposal.wish)} onKeep={() => setWish('')} />;
  const demo = !!ai && isDemo(ai, choiceFor(project, 'drawer').connection);
  return (
    <Section id="drawing" title="Drawing" note={drawing ? undefined : 'None'} className="drawing-settings">
      {drawing && !assetId && <span className="own-picture"><DrawingView drawing={drawing} label={name || 'Drawing'} /></span>}
      {drawing && assetId && <p className="note">It has a drawing too. Take away the picture below to show it.</p>}
      {drawing && !assetId && (
        <Colors
          colors={drawing.colors}
          onChange={(name, value) => open.update((p) => updateElement(p, id, 'thing', (e) => (
            e.drawing ? { ...e, drawing: { ...e.drawing, colors: { ...e.drawing.colors, [name]: value } } } : e)), `${id}-color-${name}`)}
        />
      )}
      {children}
      {error && <p className="bad">{error}</p>}
      {ai && (
        <Asking open={open} task={drawTask(id)} busy={drawing ? 'Changing the drawing…' : 'Drawing it…'}>
          <WithModel open={open} project={project} ai={ai} job="drawer">
            {drawing ? (
              <form className="ask-ai" onSubmit={(e) => { e.preventDefault(); void changeDrawing(open, id, wish.trim()); }}>
                <Field label="Ask AI to change the drawing">
                  <textarea
                    className="grow" rows={1} maxLength={2000} dir="auto" value={wish} placeholder={demo ? 'Repaint it' : 'Make the roof lower'}
                    onChange={(e) => setWish(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form?.requestSubmit(); } }}
                  />
                </Field>
                <div className="buttons">
                  <button disabled={!wish.trim()}><Icon name="ai" />Change with AI</button>
                  <button type="button" onClick={() => void drawThing(open, id)} title="Starts again from the name and description. You choose whether to keep it.">Draw a new one</button>
                </div>
              </form>
            ) : (
              <div className="buttons">
                <button disabled={!name.trim() && !about?.trim()} onClick={() => void drawThing(open, id)}><Icon name="ai" />Create with AI</button>
              </div>
            )}
            {demo ? <DemoNote /> : null}
            <Who ai={ai} project={project} job="drawer" />
          </WithModel>
        </Asking>
      )}
      {!drawing && <p className="note">Uses the name and the description above. {assetId ? 'Your picture stays until you choose to keep the drawing.' : 'You see it before it is used.'}</p>}
      {!drawing && artOf(project, element) === 'painted' && <p className="note">This sounds better painted: see Picture below.</p>}
    </Section>
  );
}

const DemoNote = () => <p className="note">The demo always draws the same car, whatever you ask for.</p>;

export function Colors({ colors, onChange }: { colors: Drawing['colors']; onChange: (name: string, value: string) => void }) {
  const names = Object.keys(colors);
  if (names.length === 0) return null;
  return (
    <div className="colors swatches">
      {names.map((name) => (
        <Color
          key={name} label={name.replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase())} value={colors[name]}
          onChange={(value) => onChange(name, value)}
        />
      ))}
    </div>
  );
}

const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;

/** What is different, in numbers the studio counted itself. */
export function describe(from: Drawing, to: Drawing): string {
  const { added, changed, removed, recolored, same } = compareDrawings(from, to);
  const parts = [
    changed && `${plural(changed, 'shape')} changed`, added && `${plural(added, 'shape')} added`, removed && `${plural(removed, 'shape')} removed`, recolored && `${plural(recolored, 'colour')} changed`,
  ].filter(Boolean);
  return `${parts.join(', ') || 'Only the order changed'}. ${same === 0 ? '' : `${plural(same, 'shape')} ${same === 1 ? 'is' : 'are'} exactly as before.`}`;
}

function Compare({ open, project, element, proposal, onKeep, onDiscard }: Props & { proposal: Proposal; onKeep: () => void; onDiscard: () => void }) {
  const { drawing, from } = proposal;
  const picture = assetSource(project, element.assetId);
  const now = element.drawing;
  const moved = !!from && JSON.stringify(from) !== JSON.stringify(now ?? null);
  const done = () => proposalsOf(open).set(element.id, null);
  return (
    <section className="drawing-settings">
      <h3>Keep this drawing?</h3>
      <div className="compare">
        <figure>
          <span className="own-picture">
            {picture ? <img src={picture} alt="As it is now" /> : now ? <DrawingView drawing={now} label="As it is now" /> : <small>Only a stand-in</small>}
          </span>
          <figcaption>Before</figcaption>
        </figure>
        <figure>
          <span className="own-picture"><DrawingView drawing={drawing} label="The new drawing" /></span>
          <figcaption>After</figcaption>
        </figure>
      </div>
      {proposal.wish && <p className="note">You asked: “{proposal.wish}”</p>}
      {from && <p className="note">{describe(from, drawing)}</p>}
      {moved && <p className="note">You changed the drawing after asking. Keeping this one replaces those changes.</p>}
      {picture && <p className="note">Keeping it takes your picture off this thing. The picture stays in the cartoon, and Undo puts it back.</p>}
      <div className="buttons">
        <button className="primary" onClick={() => { open.update((p) => keepDrawing(p, element.id, drawing, !!from)); done(); onKeep(); }}>Keep</button>
        <button onClick={() => { done(); onDiscard(); }}>Discard</button>
      </div>
    </section>
  );
}
