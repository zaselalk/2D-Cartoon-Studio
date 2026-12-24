/** Whether something in the script is made new, or comes from the library. */
import { type ReactNode, useState } from 'react';
import { WaitButton } from '../Busy';
import { updateElement } from '../document/edit';
import { type Keepable, markFor } from '../document/linked';
import type { Element, Project } from '../document/schema';
import { findElement } from '../elements';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { Lines } from '../story/parts';
import { ChooseItem } from './ChooseItem';
import { ItemPicture, KIND_NAMES } from './ItemCard';
import { type LibraryEntry, sameStyle } from './items';
import { fillFrom, makeNew } from './script';
import { fetchItem } from './store';

/** The cartoon's copy of an item, if that stands in for something in the script. */
export function copyFor(project: Project, id: string): Element | undefined {
  const mark = markFor(project.story?.script, id);
  const e = mark && mark.way !== 'new' ? findElement(project, id) : undefined;
  return e?.from ? e : undefined;
}

/** `children` is what the writer says about it, which only counts for what is made new. */
export function InScript({ open, project, library, id, kind, name, children }: {
  open: OpenProject; project: Project; library: LibraryEntry[]; id: string; kind: Keepable; name: string; children?: ReactNode;
}) {
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  const mark = markFor(project.story?.script, id);
  const copy = copyFor(project, id);
  const entry = mark && library.find((e) => e.id === mark.item);
  const way = copy ? mark!.way : 'new';
  const any = library.some((e) => e.kind === kind);
  const take = async (itemId: string, next: 'use' | 'extend', why?: string) => {
    const item = await fetchItem(project.id, itemId);
    open.update((p) => fillFrom(p, id, item, next, { why }));
  };
  const choose = async (next: 'use' | 'extend') => {
    setBusy(next);
    setProblem('');
    try {
      await take(mark!.item, next, mark!.why);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  };
  if (!mark && !any) return children;
  const what = entry?.name ?? copy?.name ?? 'it';
  const said = (!copy || (way === 'extend' && kind === 'character')) && children;
  return (
    <>
      {kind !== 'place' && said}
      <div className="from-library">
        {mark && (entry || copy) ? (
          <>
            {entry && <ItemPicture entry={entry} />}
            <div>
              <div className="buttons" role="group" aria-label={`Where ${name || 'this'} comes from`}>
                <WaitButton waiting={busy === 'use'} disabled={!!busy || !entry} className={way === 'use' ? 'chosen' : ''} aria-pressed={way === 'use'} title="Just as it is in the library. Free" onClick={() => void choose('use')}>Use “{what}”</WaitButton>
                <WaitButton
                  waiting={busy === 'extend'} disabled={!!busy || !entry} className={way === 'extend' ? 'chosen' : ''} aria-pressed={way === 'extend'}
                  title={kind === 'character' ? 'The same person in other clothes' : 'The same with something changed, by one request'} onClick={() => void choose('extend')}
                >
                  Extend it
                </WaitButton>
                <button disabled={!!busy} className={way === 'new' ? 'chosen' : ''} aria-pressed={way === 'new'} title={`A new ${KIND_NAMES[kind][0].toLowerCase()} from the script’s description`} onClick={() => open.update((p) => makeNew(p, id))}>Make new</button>
                {any && <button className="quiet" disabled={!!busy} onClick={() => setChoosing(true)}>Another one</button>}
              </div>
              {mark.why && <small>The writer: {mark.why}</small>}
              {entry && !sameStyle(entry, project) && <small className="other-style" title={`Drawn like this: ${entry.style}`}>Another art style</small>}
              {copy && way === 'extend' && copy.kind !== 'character' && <ToChange open={open} element={copy} />}
              {way === 'extend' && kind === 'character' && <small>Same face and voice. Other clothes than in the library are drawn for this cartoon.</small>}
              {copy?.about && way === 'use' && <small className="about-it">{copy.about}</small>}
            </div>
          </>
        ) : (
          <button className="quiet" title={project.story?.script?.library ? 'To be made new: the writer took nothing from your library for this' : 'Instead of making a new one'} onClick={() => setChoosing(true)}><Icon name="library" />Use one from the library</button>
        )}
      </div>
      {problem && <p className="bad" role="alert">{problem}</p>}
      {kind === 'place' && said}
      {choosing && <ChooseItem kinds={[kind]} style={project.style} like={name} onClose={() => setChoosing(false)} onChoose={(e) => take(e.id, 'use')} />}
    </>
  );
}

/** What has to be different from the library. It is made with one request, like everything that is missing. */
export function ToChange({ open, element }: { open: OpenProject; element: Element }) {
  if (element.kind !== 'thing' && element.kind !== 'picture' && element.kind !== 'place') return null;
  const { id, kind, name, change = '' } = element;
  return (
    <label className="to-change">
      <small>What should be different</small>
      <Lines label={`What should be different about ${name}`} max={500} value={change} placeholder={kind === 'place' ? 'At night, with the lamps on' : 'Blue instead of red'} onChange={(next) => open.update((p) => updateElement(p, id, kind, (e) => ({ ...e, change: next })), `change-${id}`)} />
    </label>
  );
}
