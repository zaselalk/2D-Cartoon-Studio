/** Which model a cartoon uses for each job. */
import type { AiChoice, AiJob, Project, Speaker } from '../document/schema.ts';
import type { AiState, ModelInfo } from './types.ts';

/** The offline stand-in, which every job falls back on until it is given a model. */
export const demoChoice = (job: AiJob): AiChoice => ({ connection: 'demo', model: 'demo', ...(job === 'voice' ? { voice: 'middle' } : {}) });

export const choiceFor = (p: Project, job: AiJob): AiChoice => p.ai?.[job] ?? demoChoice(job);
export const voiceFor = (p: Project, speaker: Speaker | undefined): AiChoice => speaker?.voice ?? choiceFor(p, 'voice');

/** Whether it can be told to think less, or was, by the time its service no longer says so. */
export const hasLess = (choice: AiChoice, model: ModelInfo | undefined): boolean => !!model?.thinksLess || choice.think === 'less';

/** Gives a cartoon these models and leaves its other jobs alone. */
export const chooseModels = (p: Project, choices: Partial<Record<AiJob, AiChoice>>): Project => ({ ...p, ai: { ...p.ai, ...choices } });

/** A cartoon from when models were shared by all of them goes on with the ones it used. */
export const withOwnModels = (p: Project, ai: AiState): Project => (p.ownModels ? p : { ...p, ai: { ...ai.jobs, ...p.ai }, ownModels: true });
