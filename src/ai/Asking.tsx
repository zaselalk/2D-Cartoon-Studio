import type { ReactNode } from 'react';
import type { AiJob, Project } from '../document/schema';
import type { OpenProject } from '../projectStore';
import { tasksOf, useTask } from './tasks';
import type { AiState } from './types';
import { choiceFor } from './work';

export const isDemo = (ai: AiState, connection: string) => !!ai.connections.find((c) => c.id === connection)?.builtIn;

/** Says who will answer, and warns that the demo is not really AI. */
export function Who({ ai, project, job }: { ai: AiState; project: Project; job: AiJob }) {
  const choice = choiceFor(project, ai, job);
  const connection = ai.connections.find((c) => c.id === choice.connection);
  if (!connection) return <small className="bad">The service for this job is not set up on this computer. Choose another in AI settings.</small>;
  return <small>{connection.builtIn ? job === 'writer' ? 'By the demo: free, but it always writes the same sample. Choose a real writer in AI settings.' : 'By the demo: free, but not real AI.' : `By ${choice.model}, through ${connection.label}. One request.`}</small>;
}

/** The buttons that start a piece of AI work, replaced by its progress while it runs, with any problem below. */
export function Asking({ open, task, busy, children }: { open: OpenProject; task: string; busy: string; children: ReactNode }) {
  const state = useTask(open, task);
  return (
    <>
      {state?.running ? (
        <div className="asking" role="status">
          <span className="spinner" />
          <span>{busy}{state.total > 1 && ` ${state.done} of ${state.total} done`}</span>
          <button type="button" onClick={() => tasksOf(open).cancel(task)}>Cancel</button>
        </div>
      ) : children}
      {state?.error && <p className="bad" role="alert">{state.error}</p>}
    </>
  );
}
