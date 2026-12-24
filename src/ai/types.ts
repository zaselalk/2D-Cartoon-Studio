/** What the page and the local server tell each other about AI. Keys never appear here. */
import type { Drawing } from '../document/drawing';
import type { AiChoice, AiJob } from '../document/schema';

export type AiKind = 'text' | 'speech' | 'image';

export interface ConfigField {
  key: string;
  label: string;
  /** Secrets go to the server and never come back. */
  kind: 'secret' | 'url';
  required: boolean;
  placeholder?: string;
  help?: string;
}

export interface ProviderInfo {
  id: string;
  label: string;
  about: string;
  fields: ConfigField[];
  /** Well-known services this provider can reach, to save looking up their address. */
  presets?: { label: string; config: Record<string, string> }[];
}

export interface ConnectionInfo {
  id: string;
  provider: string;
  label: string;
  config: Record<string, string>;
  /** Which secrets have been entered. */
  secrets: Record<string, boolean>;
  /** The offline demo is always there and cannot be changed. */
  builtIn: boolean;
}

/** US dollars. What a service does not say is left out. */
export interface Rates {
  /** Per token of text read, and of text written. */
  input?: number;
  output?: number;
  /** Per picture of the usual size, second of speech, or character spoken. */
  picture?: number;
  second?: number;
  character?: number;
}

/** Published test results. `thinking` is out of 100 (Artificial Analysis); the others are Elo ratings (Design Arena). */
export interface Scores { thinking?: number; svg?: number; picture?: number; voice?: number }

export interface VoiceInfo { id: string; name?: string; note?: string }

export interface ModelInfo {
  id: string;
  name: string;
  /** Short description of the price, when the provider gives one. */
  price?: string;
  free?: boolean;
  /** Text: replies can be held to a schema. Undefined when unknown. */
  structured?: boolean;
  /** Speech: voices on offer. Undefined when the provider does not list them. */
  voices?: VoiceInfo[];
  /** Speech: file formats and whether word times come with the sound. */
  formats?: string[];
  wordTimes?: boolean;
  /** Image: how many pictures can be given as a reference. */
  references?: number;

  // For suggestions. Undefined always means not known, never no.
  rates?: Rates;
  scores?: Scores;
  /** Text: how many tokens fit in one request. */
  context?: number;
  /** Speech: language codes. */
  languages?: string[];
  /** Image: whether it can leave the background see-through. */
  transparent?: boolean;
  /** Image: aspect ratios such as "9:16". */
  shapes?: string[];
  /** Whether a free account cannot use it. */
  paidOnly?: boolean;
  /** The day the service will stop offering it. */
  ends?: string;
}

export interface AiState {
  providers: ProviderInfo[];
  connections: ConnectionInfo[];
  /** The models all cartoons shared before each had its own. Only cartoons from then still look here. */
  jobs: Partial<Record<AiJob, AiChoice>>;
  /** The writer chosen last, to start the next cartoon with. */
  lastWriter?: AiChoice;
}

export interface WordTime { text: string; start: number; end: number }

/** The outcome of one request. `usd` is null when the provider does not say. */
export type AiResult = { usd: number | null } & (
  | { kind: 'text'; text: string }
  | { kind: 'drawing'; drawing: Drawing }
  | { kind: 'speech'; type: string; words?: WordTime[]; data?: string; file?: string }
  | { kind: 'image'; type: string; data?: string; file?: string }
);

export interface AiRunRequest {
  job: AiJob;
  choice: AiChoice;
  /** Words to speak or picture to paint. Left out, a short sample is used. */
  input?: string;
  aspectRatio?: string;
  /** File of an earlier picture in the project whose style to match, for models that can. */
  reference?: string;
}
