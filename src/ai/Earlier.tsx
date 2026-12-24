/** Earlier versions of a painting or drawing, to compare with the one there is and to go back to. */
import { useState } from 'react';
import { goBackTo, type Version, versionOf } from '../document/edit';
import type { ElementOf, Project } from '../document/schema';
import { DrawingView } from '../DrawingView';
import type { OpenProject } from '../projectStore';
import { assetSource } from './work';

function Look({ project, version, label }: { project: Project; version: Version; label: string }) {
  const source = assetSource(project, version.assetId);
  return source ? <img src={source} alt={label} /> : version.drawing ? <DrawingView drawing={version.drawing} label={label} /> : <small>Gone</small>;
}

export function Earlier({ open, project, element }: { open: OpenProject; project: Project; element: ElementOf<'thing' | 'picture' | 'place'> }) {
  const [shown, setShown] = useState<number | null>(null);
  const { earlier = [], id } = element;
  const now = versionOf(element);
  const version = shown === null ? undefined : earlier[shown];
  if (earlier.length === 0) return null;
  return (
    <div className="earlier">
      <small id={`earlier-${id}`}>Earlier versions</small>
      <ul aria-labelledby={`earlier-${id}`}>
        {earlier.map((x, i) => (
          <li key={i}>
            <button className={i === shown ? 'chosen' : ''} aria-pressed={i === shown} aria-label={`Compare with earlier version ${i + 1}`} title="Compare" onClick={() => setShown(i === shown ? null : i)}><Look project={project} version={x} label="" /></button>
          </li>
        ))}
      </ul>
      {version && (
        <div className="versus">
          <div className="compare">
            <figure><span className="own-picture"><Look project={project} version={version} label="The earlier version" /></span><figcaption>Earlier</figcaption></figure>
            {now && <figure><span className="own-picture"><Look project={project} version={now} label="The one in use" /></span><figcaption>In use</figcaption></figure>}
          </div>
          <div className="buttons">
            <button onClick={() => { open.update((p) => goBackTo(p, id, version)); setShown(null); }}>Use the earlier one</button>
            <button onClick={() => setShown(null)}>Close</button>
          </div>
        </div>
      )}
    </div>
  );
}
