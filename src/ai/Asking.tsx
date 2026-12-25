import { type ReactNode, useContext } from 'react';
import { type AiJob, JOB_KINDS, type Project } from '../document/schema';
import type { OpenProject } from '../projectStore';
import { choiceFor } from './choices';
import { OpenModels } from './ChooseModel';
import { AskToWait, FreeLeft, sayWhen, useCountdown } from './FreeLeft';
import { LiveLine } from './LiveLine';
import { useModels } from './store';
import { tasksOf, useTask } from './tasks';
import type { AiState } from './types';

export const isDemo = (ai: AiState, connection: string) => !!ai.connections.find((c) => c.id === connection)?.builtIn;

/** Says who will answer, warns that the demo is not really AI, and leads to choosing another. */
export function Who({ ai, project, job }: { ai: AiState; project: Project; job: AiJob }) {
  const openModels = useContext(OpenModels);
  const choice = choiceFor(project, job);
  const connection = ai.connections.find((c) => c.id === choice.connection);
  const real = connection && !connection.builtIn;
  const { value: models } = useModels(real ? connection.id : undefined, JOB_KINDS[job]);
  const name = models?.find((m) => m.id === choice.model)?.name ?? choice.model;
  return (
    <small className={connection ? '' : 'bad'}>
      {!connection ? 'The service for this job is not set up on this computer.'
        : connection.builtIn ? job === 'writer' ? 'By the demo: free, but it always writes the same sample.' : 'By the demo: free, but not real AI.'
          : `By ${name}, through ${connection.label}. One request.`}
      {openModels && <> <button type="button" className="link" onClick={() => openModels(job)}>{real ? 'Change' : 'Choose a model'}</button></>}
      {real && <FreeLeft connection={connection.id} model={choice.model} inline />}
    </small>
  );
}

/** Who does a piece of work, for those long enough to say how fast it goes. */
const jobOf = (task: string): AiJob | undefined => (task === 'script' ? 'writer' : task === 'storyboard' ? 'director' : task.startsWith('draw') ? 'drawer' : undefined);

/** The buttons that start a piece of AI work, replaced by its progress while it runs, with any problem below. */
export function Asking({ open, task, busy, children }: { open: OpenProject; task: string; busy: string; children: ReactNode }) {
  const state = useTask(open, task);
  const job = jobOf(task);
  return (
    <>
      {state?.running ? (
        <div className="asking" role="status">
          <span className="spinner" />
          <span>
            {busy}{state.total > 1 && ` ${state.done} of ${state.total} done`}
            <LiveLine key={state.since} since={state.since} live={state.live} job={job} less={!!job && choiceFor(open.getState().project, job).think === 'less'} />
          </span>
          <button type="button" onClick={() => tasksOf(open).cancel(task)}>Cancel</button>
        </div>
      ) : state?.wait?.chosen ? <Waiting until={state.wait.until} onCancel={() => tasksOf(open).cancel(task)} /> : children}
      {state?.error && <p className="bad" role="alert">{state.error}</p>}
      {state?.wait && !state.wait.chosen && (
        <AskToWait until={state.wait.until} held={!!state.wait.held} onWait={() => tasksOf(open).waitFor(task)} onAnyway={() => void tasksOf(open).sendAnyway(task)} />
      )}
    </>
  );
}

function Waiting({ until, onCancel }: { until: number; onCancel: () => void }) {
  const seconds = useCountdown(until);
  return (
    <div className="asking" role="status">
      <span className="spinner" />
      <span>Waiting for room. It is sent {sayWhen(until, seconds)}.</span>
      <button type="button" onClick={onCancel}>Cancel</button>
    </div>
  );
}
