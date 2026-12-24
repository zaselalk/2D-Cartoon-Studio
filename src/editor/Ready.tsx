/** The last look before exporting. */
import { useEffect, useMemo, useState } from 'react';
import { voiceFor } from '../ai/choices';
import { useOffers } from '../ai/store';
import type { AiState } from '../ai/types';
import { Dialog } from '../Dialog';
import { type Finding, readyFindings } from '../document/ready';
import type { Project } from '../document/schema';
import { speakersOf } from '../elements';

/** What is worth a look now. Worked out shortly after a change, so that dragging stays smooth, or at once when `eager`. */
export function useFindings(project: Project, ai: AiState | undefined, eager: boolean): Finding[] {
  const [settled, setSettled] = useState(project);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(project), 500);
    return () => clearTimeout(timer);
  }, [project]);
  const voices = [...new Set(speakersOf(project).map((s) => voiceFor(project, s).connection))].join();
  // Only the services that give someone a voice are asked about voices.
  const connections = useMemo(() => (ai?.connections ?? []).filter((c) => voices.split(',').includes(c.id)), [ai, voices]);
  const { offers } = useOffers(connections, 'speech');
  const shown = eager ? project : settled;
  return useMemo(() => readyFindings(shown, (choice) =>
    offers.speech.find((o) => o.connection.id === choice.connection && o.model.id === choice.model)?.model.voices?.find((v) => v.id === choice.voice)), [shown, offers]);
}

export function ReadyDialog({ findings, onGo, onFix, onVoices, onExport, onClose }: {
  findings: Finding[]; onGo: (at: NonNullable<Finding['at']>) => void; onFix: (fix: NonNullable<Finding['fix']>) => void; onVoices: () => void; onExport: () => void; onClose: () => void;
}) {
  return (
    <Dialog title={findings.length > 0 ? 'Ready to export?' : 'Ready to export'} onClose={onClose}>
      {findings.length > 0
        ? <p className="note">{findings.length === 1 ? 'One thing is' : `${findings.length} things are`} worth a look first. Any of them may be just what you want.</p>
        : <p className="good">Nothing left to look at.</p>}
      <ul className="findings">
        {findings.map(({ id, text, why, at, fix, voices }) => (
          <li key={id}>
            <span className="about"><b>{text}</b><small>{why}</small></span>
            <span className="buttons">
              {at && <button onClick={() => onGo(at)}>Go there</button>}
              {fix && <button onClick={() => onFix(fix)}>{fix.label}</button>}
              {voices && <button onClick={onVoices}>{voices}</button>}
            </span>
          </li>
        ))}
      </ul>
      <div className="buttons">
        <button className="primary" onClick={onExport}>{findings.length > 0 ? 'Export anyway' : 'Export video'}</button>
        <button onClick={onClose}>Keep editing</button>
      </div>
    </Dialog>
  );
}
