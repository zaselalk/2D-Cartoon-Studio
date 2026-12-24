import { useCallback, useEffect, useRef, useState } from 'react';
import { OpenModels } from '../ai/ChooseModel';
import { QueueBar } from '../ai/Making';
import { ModelsDialog } from '../ai/Models';
import { useAi } from '../ai/store';
import type { AiJob } from '../document/schema';
import { makeCommands } from '../editor/commands';
import { ElementSettings } from '../editor/ElementSettings';
import { Field } from '../editor/fields';
import { Panel } from '../editor/Panel';
import { Preview } from '../editor/Preview';
import type { Selection } from '../editor/selection';
import { Icon } from '../Icon';
import { Player } from '../player';
import { type OpenProject, SAVE_LABEL, useOpenProject } from '../projectStore';
import { ArtGuide } from '../story/ArtGuide';
import { KIND_NAMES } from './ItemCard';
import { mainOf } from './items';
import { itemAddress, useLibrary } from './store';

const message = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One library item, to change on its own. */
export function ItemPage({ open, onClose }: { open: OpenProject; onClose: () => void }) {
  const { project, save, canUndo, canRedo } = useOpenProject(open);
  const { value: ai } = useAi();
  const { value: entries } = useLibrary();
  const [failure, setFailure] = useState('');
  const [previewProblem, setPreviewProblem] = useState('');
  const [showModels, setShowModels] = useState<AiJob | boolean>(false);
  const onError = useCallback((error: unknown) => setFailure(message(error)), []);
  const [player] = useState(() => new Player(project, onError));
  const [pieceId, setPieceId] = useState<string>();
  const main = mainOf(project);
  const { kind, origin } = project.item!;
  const select = useCallback((next: Selection) => setPieceId(next.kind === 'element' ? next.pieceId : undefined), []);
  const [commands] = useState(() => makeCommands({ open, player, select, setSelection: select, onError, onFreshLine: () => {}, onNotice: () => {}, onEditWords: () => {} }));

  useEffect(() => {
    const stop = open.subscribe(() => player.setProject(open.getState().project));
    return () => { stop(); player.dispose(); };
  }, [open, player]);
  const keys = useRef((_: KeyboardEvent) => {});
  keys.current = (e) => {
    if (e.defaultPrevented || document.querySelector('dialog[open], :popover-open')) return;
    const box = (e.target as HTMLElement).matches('textarea, select, input:not([type=range]):not([type=checkbox]):not([type=color])');
    const key = e.key.toLowerCase();
    if ((e.ctrlKey || e.metaKey) && key === 'z' && !e.shiftKey) open.undo();
    else if ((e.ctrlKey || e.metaKey) && (key === 'y' || key === 'z')) open.redo();
    else if (key === ' ' && !box && !(e.target as HTMLElement).closest('button, summary, input')) player.toggle();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const listener = (e: KeyboardEvent) => keys.current(e);
    addEventListener('keydown', listener);
    return () => removeEventListener('keydown', listener);
  }, []);

  const [one, , icon] = KIND_NAMES[kind];
  const known = origin && entries?.some((e) => e.id === origin.id);
  return (
    <OpenModels value={(job) => setShowModels(job ?? true)}>
      <main className="editor item-page">
        <header className="top">
          <button className="quiet" onClick={onClose} title="Library" aria-label="Library"><Icon name="back" /></button>
          <b className="title">{project.name}</b>
          <span className={save.kind === 'error' ? 'bad' : 'size roomy'} role="status">{SAVE_LABEL[save.kind]}</span>
          <button className="quiet" onClick={() => open.undo()} disabled={!canUndo} aria-label="Undo" title="Undo (Ctrl+Z)"><Icon name="undo" /></button>
          <button className="quiet" onClick={() => open.redo()} disabled={!canRedo} aria-label="Redo" title="Redo (Ctrl+Shift+Z)"><Icon name="redo" /></button>
          <button className="quiet" onClick={() => setShowModels(true)} aria-label="Models" title="Which AI model does which job for this item"><Icon name="models" /><span className="roomy">Models</span></button>
        </header>
        <div className="item-view">
          <p className="note">
            In the library{origin && <>, extends {known ? <a href={`#${itemAddress(origin.id)}`}>{origin.name}</a> : `“${origin.name}”`}</>}. Cartoons that have it keep their own copy, and say when there is a newer version.
          </p>
          {main
            ? <Preview open={open} project={project} player={player} onSelect={select} onProblem={setPreviewProblem} quiet {...(main.kind === 'place' ? { commands, selection: { kind: 'element', elementId: main.id, pieceId } } : {})} />
            : <ul className="guide-sample" aria-label="Its colours">{project.guide?.colors.map((c, i) => <li key={i} style={{ background: c.hex }}><span>{c.name}</span></li>)}</ul>}
        </div>
        {main ? (
          <ElementSettings key={main.id} alone open={open} project={project} element={main} pieceId={pieceId} scene={project.scenes[0]} commands={commands} onSelect={select} onError={onError} />
        ) : (
          <Panel title={one} icon={icon}>
            <Field label="Name"><input type="text" maxLength={80} value={project.name} onChange={(e) => { const name = e.target.value; if (name) open.update((p) => ({ ...p, name }), 'name'); }} /></Field>
            {ai && <ArtGuide open={open} project={project} ai={ai} />}
          </Panel>
        )}
        <div className="toasts">
          {save.kind === 'error' && <p className="bad" role="alert">{save.message}</p>}
          {previewProblem && <p className="bad" role="alert">{previewProblem}</p>}
          {failure && <p className="bad" role="alert">{failure}<button className="quiet" onClick={() => setFailure('')} aria-label="Dismiss"><Icon name="close" /></button></p>}
          <QueueBar open={open} />
        </div>
        {showModels && <ModelsDialog open={open} project={project} job={showModels === true ? undefined : showModels} onClose={() => setShowModels(false)} />}
      </main>
    </OpenModels>
  );
}
