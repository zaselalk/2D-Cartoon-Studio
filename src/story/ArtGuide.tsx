/** The art guide of a cartoon, and how each of its places and things is seen. */
import { useState } from 'react';
import { Asking, Who } from '../ai/Asking';
import type { AiState } from '../ai/types';
import { writeGuide } from '../ai/work';
import { hasGuide, NO_GUIDE, type Sight, viewOfPlace, viewOfThing } from '../document/guide';
import type { Guide, PlaceView, Project, ThingView } from '../document/schema';
import { Choice, Color, Field } from '../editor/fields';
import { Icon } from '../Icon';
import { ChooseItem } from '../library/ChooseItem';
import { InLibrary } from '../library/InLibrary';
import { takeItem } from '../library/store';
import type { OpenProject } from '../projectStore';
import { Lines } from './parts';

export const PLACE_VIEW_LABELS: Record<PlaceView, string> = { level: 'Eye level', low: 'Low down, looking up', far: 'Far away', high: 'High up, looking out', inside: 'Inside a room' };
export const THING_VIEW_LABELS: Record<ThingView, string> = { side: 'The side', front: 'The front', corner: 'A corner' };

const FIELDS: [Exclude<keyof Guide, 'colors'>, string, number, string][] = [
  ['setting', 'Where and when', 500, 'Sri Lanka in the 5th century: red brick, carved stone, cotton robes'],
  ['look', 'Shapes and materials that come back', 500, 'Curved outlines, lotus and lion patterns, worn stone'],
  ['light', 'Light', 300, 'Warm evening sun'], ['avoid', 'What does not belong', 500, 'Modern buildings, snow'],
];

export function ArtGuide({ open, project, ai }: { open: OpenProject; project: Project; ai: AiState }) {
  const has = hasGuide(project);
  const [editing, setEditing] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const guide = project.guide ?? NO_GUIDE;
  const change = (to: Partial<Guide>, merge?: string) => open.update((p) => ({ ...p, guide: { ...p.guide ?? NO_GUIDE, ...to } }), merge && `guide-${merge}`);
  const setColor = (i: number, to: Partial<Guide['colors'][number]>) => change({ colors: guide.colors.map((c, n) => (n === i ? { ...c, ...to } : c)) }, `color-${i}`);
  return (
    <section className="art-guide">
      <h2>Art guide</h2>
      <p className="note">Goes with every request for a painting or drawing, so that all pictures belong together.</p>
      {!has && (
        <Asking open={open} task="guide" busy="Writing the art guide…">
          <div className="buttons">
            <button onClick={() => void writeGuide(open)}><Icon name="ai" />Write an art guide</button>
            <button onClick={() => { change({}); setEditing(true); }}>Write it myself</button>
          </div>
          <p className="note">The writer reads the cartoon and fills in the place and time, colours and light, and what each place is known by. Nothing you have made changes.</p>
          <Who ai={ai} project={project} job="writer" />
        </Asking>
      )}
      {has && !editing && (
        <div className="guide-summary">
          <p>{guide.setting || project.style}</p>
          <ul className="guide-colors" aria-label="Colours">{guide.colors.map((c, i) => <li key={i}><i style={{ background: c.hex }} />{c.name}</li>)}</ul>
          {guide.light && <small>{guide.light}</small>}
        </div>
      )}
      {editing && (
        <>
          <Field label="How it is drawn"><Lines label="How it is drawn" max={2000} value={project.style} onChange={(style) => open.update((p) => ({ ...p, style }), 'style')} /></Field>
          {FIELDS.map(([key, label, max, example]) => (
            <Field key={key} label={label}><Lines label={label} max={max} value={guide[key]} placeholder={example} onChange={(value) => change({ [key]: value }, key)} /></Field>
          ))}
          <div className="f">
            <span>Colours</span>
            <ul className="guide-colors edit">
              {guide.colors.map((c, i) => (
                <li key={i}>
                  <Color label={c.name || 'Colour'} value={c.hex} onChange={(hex) => setColor(i, { hex })} />
                  <input type="text" aria-label="What this colour is for" maxLength={40} value={c.name} placeholder="Rock" onChange={(e) => setColor(i, { name: e.target.value })} />
                  <button className="quiet" aria-label={`Remove ${c.name || 'this colour'}`} title="Remove" onClick={() => change({ colors: guide.colors.filter((_, n) => n !== i) })}><Icon name="close" /></button>
                </li>
              ))}
              {guide.colors.length < 10 && <li><button className="quiet" onClick={() => change({ colors: [...guide.colors, { name: '', hex: '#c48a5c' }] })}><Icon name="plus" />Add a colour</button></li>}
            </ul>
          </div>
        </>
      )}
      <div className="buttons">
        {(has || editing) && <button onClick={() => setEditing(!editing)}>{editing ? 'Done' : 'Change the guide'}</button>}
        {!project.item && <button onClick={() => setChoosing(true)}><Icon name="library" />Use one from the library</button>}
      </div>
      {!project.item && has && <InLibrary open={open} project={project} element={null} />}
      {choosing && <ChooseItem kinds={['guide']} onClose={() => setChoosing(false)} onChoose={async (entry) => { await takeItem(open, entry.id); setEditing(false); }} />}
    </section>
  );
}

/** What a place is known by, and from where and in what light it is seen. */
export function SightFields({ value, name, onChange }: { value: Sight; name: string; onChange: (to: Sight, merge?: string) => void }) {
  const text = (key: 'landmark' | 'scale' | 'light', label: string, example: string) => (
    <Field label={label}><Lines label={`${label}: ${name}`} max={200} value={value[key] ?? ''} placeholder={example} onChange={(words) => onChange({ [key]: words }, key)} /></Field>
  );
  return (
    <div className="sight">
      {text('landmark', 'Known by', 'The huge flat-topped rock')}
      <Choice label="Seen from" value={viewOfPlace(value)} options={PLACE_VIEW_LABELS} onChange={(view) => onChange({ view })} />
      {text('scale', 'How large it is', 'As high as a hundred people')}
      {text('light', 'Light here', 'Golden light before sunset')}
    </div>
  );
}

export const ThingViewChoice = ({ value, onChange }: { value: { view?: ThingView }; onChange: (view: ThingView) => void }) => (
  <Choice label="Shows us" value={viewOfThing(value)} options={THING_VIEW_LABELS} onChange={onChange} />
);
