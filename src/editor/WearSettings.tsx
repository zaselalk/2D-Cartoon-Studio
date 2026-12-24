/** Hair, hats and tops that AI draws for a character. Nothing changes until it is kept. */
import { useState } from 'react';
import { Asking, isDemo, Who } from '../ai/Asking';
import { JOBS, needsModel, WithModel } from '../ai/ChooseModel';
import { MakeButton, MakeProblem } from '../ai/Making';
import { choiceFor } from '../ai/choices';
import { type Proposal, proposalsOf, useProposal } from '../ai/proposals';
import { useAi } from '../ai/store';
import type { AiState } from '../ai/types';
import { changePart, drawPart, drawTask, type Item, partKey } from '../ai/work';
import { setPart } from '../document/edit';
import { followsLook, inColorsOf, type Part, PART_SLOTS, type PartSlot, recolored, withPart } from '../document/parts';
import type { Character, Project } from '../document/schema';
import { canFaceUs } from '../elements/character';
import { DrawingView } from '../DrawingView';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { Colors, describe } from './DrawingSettings';
import { Field } from './fields';
import { Section } from './Panel';
import { usePortraits } from './portraits';

const SLOTS: Record<PartSlot, { label: string; example: string; change: string; without: string }> = {
  hair: { label: 'Hair', example: 'Long wavy hair in a ponytail', change: 'Make the fringe shorter', without: 'the hair chosen under Look' },
  hat: { label: 'Hat', example: 'A golden crown with red stones', change: 'Make the brim wider', without: 'no hat' },
  top: { label: 'Top', example: 'A long red royal coat with gold buttons', change: 'Give it short sleeves', without: 'the plain top' },
};

interface Props { open: OpenProject; project: Project; element: Character }

export function WearSettings({ open, project, element }: Props) {
  const { value: ai, error } = useAi();
  const [slot, setSlot] = useState<PartSlot>('hair');
  const drawn = PART_SLOTS.filter((s) => element.parts?.[s]);
  return (
    <Section id="wear" title="Drawn hair, hat and top" closed note={drawn.length ? drawn.map((s) => SLOTS[s].label).join(', ') : 'None'} className="drawing-settings">
      <div className="slots" role="group" aria-label="What to draw">
        {PART_SLOTS.map((s) => (
          <button key={s} type="button" className="quiet" aria-pressed={s === slot} onClick={() => setSlot(s)}>{SLOTS[s].label}{element.parts?.[s] && <Icon name="check" />}</button>
        ))}
      </div>
      {error && <p className="bad">{error}</p>}
      {ai && <Slot key={`${element.id}-${slot}`} open={open} project={project} element={element} slot={slot} ai={ai} />}
    </Section>
  );
}

function Slot({ open, project, element, slot, ai }: Props & { slot: PartSlot; ai: AiState }) {
  const { id, look } = element;
  const part = element.parts?.[slot];
  const [words, setWords] = useState(part?.about ?? '');
  const [wish, setWish] = useState('');
  const key = partKey(id, slot);
  const proposal = useProposal(open, key);
  const { example, change, without } = SLOTS[slot];
  if (proposal?.part) return <Compare open={open} element={element} slot={slot} proposal={proposal} part={{ ...proposal.part, drawing: proposal.drawing }} />;
  const own = part && Object.fromEntries(Object.entries({ ...part.front?.drawing.colors, ...part.drawing.colors }).filter(([name]) => !followsLook(name)));
  const demo = isDemo(ai, choiceFor(project, 'drawer').connection);
  return (
    <>
      {part && own && (
        <>
          <span className="own-picture"><DrawingView drawing={inColorsOf(part.drawing, look)} label={part.about || SLOTS[slot].label} />{part.front && <DrawingView drawing={inColorsOf(part.front.drawing, look)} label="From the front" />}</span>
          <Colors colors={own} onChange={(name, value) => open.update((p) => setPart(p, id, slot, recolored(part, name, value)), `${key}-color-${name}`)} />
          {Object.keys(part.drawing.colors).some((name) => followsLook(name)) && <p className="note">Its main colour is under Look.</p>}
          {!part.front && <Fronts open={open} project={project} element={element} only={slot} />}
        </>
      )}
      <Asking open={open} task={drawTask(key)} busy={part ? 'Changing it…' : 'Drawing it…'}>
        <WithModel open={open} project={project} ai={ai} job="drawer">
          {part && (
            <form className="ask-ai" onSubmit={(e) => { e.preventDefault(); void changePart(open, id, slot, wish.trim()); }}>
              <Field label="Ask AI to change it">
                <textarea className="grow" rows={1} maxLength={2000} dir="auto" value={wish} placeholder={change} onChange={(e) => setWish(e.target.value)} />
              </Field>
              <div className="buttons"><button disabled={!wish.trim()}><Icon name="ai" />Change with AI</button></div>
            </form>
          )}
          <form className="ask-ai" onSubmit={(e) => { e.preventDefault(); void drawPart(open, id, slot, words.trim()); }}>
            <Field label={part ? 'Or draw a new one' : 'What should it look like?'}>
              <textarea className="grow" rows={1} maxLength={2000} dir="auto" value={words} placeholder={example} onChange={(e) => setWords(e.target.value)} />
            </Field>
            <div className="buttons">
              <button disabled={!words.trim()}><Icon name="ai" />{part ? 'Draw a new one' : 'Create with AI'}</button>
              {part && <button type="button" onClick={() => open.update((p) => setPart(p, id, slot, null))} title={`Goes back to ${without}`}>Take it off</button>}
            </div>
          </form>
          {demo && <p className="note">The demo always draws the same one, whatever you ask for.</p>}
          <Who ai={ai} project={project} job="drawer" />
        </WithModel>
      </Asking>
      {!part && <p className="note">You see it on {element.name || 'the character'} before it is used. Until then they have {without}.</p>}
    </>
  );
}

/** Offers to draw what is only known from the side, so that they can look at us. */
export function Fronts({ open, project, element, only }: Props & { only?: PartSlot }) {
  const { value: ai } = useAi();
  const missing = PART_SLOTS.filter((s) => element.parts?.[s] && !element.parts[s].front && (!only || s === only));
  if (missing.length === 0 || !ai) return null;
  const blocked = needsModel(ai, project, 'drawer');
  const names = missing.map((s) => SLOTS[s].label.toLowerCase()).join(' and ');
  return (
    <>
      <p className="note">{element.name || 'This character'} cannot look at us yet, because the {names} {missing.length > 1 ? 'are' : 'is'} only drawn from the side.</p>
      {missing.map((slot) => {
        const item: Item = { kind: 'front', elementId: element.id, slot };
        return (
          <div key={slot}>
            <MakeProblem open={open} project={project} item={item} />
            <div className="buttons"><MakeButton open={open} project={project} item={item} disabled={blocked} title={blocked ? `Choose a model for ${JOBS.drawer.doing} first` : undefined}><Icon name="ai" />Draw the {SLOTS[slot].label.toLowerCase()} from the front</MakeButton></div>
          </div>
        );
      })}
      <Who ai={ai} project={project} job="drawer" />
    </>
  );
}

function Compare({ open, element, slot, proposal, part }: { open: OpenProject; element: Character; slot: PartSlot; proposal: Proposal; part: Part }) {
  const after: Character = { ...element, parts: withPart(element.parts, slot, part) };
  const [before, standing, waving, walking, facing] = usePortraits([
    { character: element, moment: 'standing' }, { character: after, moment: 'standing' }, { character: after, moment: 'waving' }, { character: after, moment: 'walking' }, { character: after, moment: 'facing' },
  ]);
  const now = element.parts?.[slot];
  const moved = !!proposal.from && JSON.stringify(proposal.from) !== JSON.stringify(now?.drawing ?? null);
  const done = () => proposalsOf(open).set(partKey(element.id, slot), null);
  const views = [['Before', before], ['After', standing], ['Waving', waving], ['Walking', walking], ...(canFaceUs(after) ? [['Looking at us', facing] as const] : [])] as const;
  return (
    <section className="drawing-settings">
      <h3>Keep this {slot}?</h3>
      <div className="compare">
        {views.map(([label, picture]) => <figure key={label}><span className="portrait">{picture && <img src={picture} alt={label} />}</span><figcaption>{label}</figcaption></figure>)}
      </div>
      {proposal.wish && <p className="note">You asked: “{proposal.wish}”</p>}
      {proposal.from && <p className="note">{describe(proposal.from, proposal.drawing)}</p>}
      {moved && <p className="note">You changed it after asking. Keeping this one replaces those changes.</p>}
      <div className="buttons">
        <button className="primary" onClick={() => { open.update((p) => setPart(p, element.id, slot, part)); done(); }}>Keep</button>
        <button onClick={done}>Discard</button>
      </div>
    </section>
  );
}
