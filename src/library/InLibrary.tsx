/** Between an element of a cartoon, or its art guide, and the library. */
import { useState } from 'react';
import { WaitButton } from '../Busy';
import { Dialog } from '../Dialog';
import type { Element, Project } from '../document/schema';
import { Field } from '../editor/fields';
import { Icon } from '../Icon';
import type { OpenProject } from '../projectStore';
import { canKeep, guideItem, itemFrom, linkedTo } from './bring';
import { markOf } from './items';
import { linkOf, saveToLibrary, takeItem, updateItem, useLibrary } from './store';

export function InLibrary({ open, project, element }: { open: OpenProject; project: Project; /** Null is the art guide. */ element: Element | null }) {
  const { value } = useLibrary();
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState('');
  const [problem, setProblem] = useState('');
  if (element && !canKeep(element)) return null;
  const id = element?.id ?? null;
  const link = linkOf(element ? element.from : project.guideFrom, value);
  const mine = () => { const item = element ? itemFrom(project, element.id) : guideItem(project, ''); return item && markOf(item); };
  const changed = !!link && mine() !== (element ? element.from : project.guideFrom)?.mark;
  const run = async (what: string, work: () => Promise<unknown>) => {
    setBusy(what);
    setProblem('');
    try {
      await work();
      setSaving(false);
    } catch (reason) {
      setProblem(reason instanceof Error ? reason.message : String(reason));
    } finally {
      setBusy('');
    }
  };
  return (
    <div className="in-library">
      {link?.newer && mine() !== link.entry.mark && (
        <p className="rough">
          <b>A newer version is available</b> in the library.{changed && ' It replaces what you changed here.'}
          <span className="buttons">
            <WaitButton waiting={busy === 'get'} onClick={() => void run('get', () => takeItem(open, link.entry.id, id ?? undefined))}>Get it</WaitButton>
            <button className="quiet" onClick={() => open.update((p) => linkedTo(p, id, link.entry))}>Keep this one</button>
          </span>
        </p>
      )}
      <div className="library-line">
        {link && <small title={link.entry.about}><Icon name="library" /><span>{changed ? 'Began as' : link.newer ? 'From' : 'Same as'} “{link.entry.name}” in the library</span></small>}
        {(!link || changed) && <button className={link ? 'link' : 'quiet'} onClick={() => setSaving(true)}>{!link && <Icon name="library" />}{link ? 'Save changes' : 'Save to library'}</button>}
      </div>
      {problem && !saving && <p className="bad" role="alert">{problem}</p>}
      {saving && (
        <SaveDialog
          name={element?.name || project.name} guide={!element} into={link?.entry.name} busy={busy} problem={problem} onClose={() => setSaving(false)}
          onUpdate={() => void run('update', () => updateItem(open, id, link!.entry.id))} onSave={(name) => void run('save', () => saveToLibrary(open, id, name))}
        />
      )}
    </div>
  );
}

function SaveDialog({ name: first, guide, into, busy, problem, onUpdate, onSave, onClose }: {
  name: string; guide: boolean; /** The item this is a copy of. */ into?: string; busy: string; problem: string; onUpdate: () => void; onSave: (name: string) => void; onClose: () => void;
}) {
  const [name, setName] = useState(into === undefined ? first : `${first.slice(0, 70)} 2`);
  return (
    <Dialog title="Save to library" onClose={onClose}>
      {into !== undefined && (
        <section className="save-way">
          <h3>Change “{into}”</h3>
          <p className="note">Cartoons that have it keep their copy, and say that there is a newer version.</p>
          <div className="buttons"><WaitButton className="primary" waiting={busy === 'update'} disabled={!!busy} onClick={onUpdate}>Change it in the library</WaitButton></div>
        </section>
      )}
      <form className="save-way" onSubmit={(e) => { e.preventDefault(); onSave(name.trim()); }}>
        {into !== undefined && <h3>Or keep both</h3>}
        <Field label="Name in the library"><input type="text" required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></Field>
        <p className="note">{into !== undefined ? `Saved as something new that extends “${into}”.` : guide ? 'The place and time, look, colours, light and drawing style, for other cartoons to use.' : 'A copy for all your cartoons. This one stays as it is.'}</p>
        <div className="buttons"><WaitButton className={into === undefined ? 'primary' : ''} waiting={busy === 'save'} disabled={!!busy || !name.trim()}>{into === undefined ? 'Save' : 'Save as a new one'}</WaitButton></div>
      </form>
      {problem && <p className="bad" role="alert">{problem}</p>}
    </Dialog>
  );
}
