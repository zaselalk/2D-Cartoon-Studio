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
  /** Its usual model for comparing texts by meaning, if it has any. */
  embeds?: string;
  /** Whether it can search the web for the studio. */
  searches?: boolean;
  /** Whether it allows only so many requests to free models, and tells how many are left. */
  limitsFree?: boolean;
  /** Why not, if there is more to say than that the studio does not support it. */
  noSearch?: string;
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

export interface VoiceInfo {
  id: string; name?: string;
  /** What it is like, in a word or two. */
  note?: string;
  /** Only as the service says. Missing means not known, and is never guessed from the name. */
  gender?: 'female' | 'male';
  accent?: string;
  /** The one it is made for, as a code such as "en-GB". Missing when it suits any, or when that is not known. */
  language?: string;
}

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
  /** Text: whether it can use web search, where the service has that. */
  search?: boolean;
  /** Text: the setting that makes it think less than it does by itself. Only for models known to have one. */
  thinksLess?: 'low' | 'minimal' | 'none';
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
  /** What a large library is searched with by meaning, once that is turned on. */
  matcher?: AiChoice;
}

/** Requests to free models that a service still allows today. */
export interface FreeLeft {
  used: number; limit: number; remaining: number;
  /** When the count starts again, in milliseconds since 1970. */
  resetsAt: number;
  perMinute: number;
}

/** How far an answer that is still being written has come. */
export interface Progress {
  /** It is still thinking, and nothing of the answer itself has come. */
  thinking: boolean;
  /** Written so far. Only roughly: services count exactly just once, at the end. */
  tokens: number;
  /** The first answer did not fit, and this is the corrected one. */
  again?: boolean;
}

export interface WordTime { text: string; start: number; end: number }

/** What one request used up. Whatever the service does not say is left out. */
export interface Used {
  /** Dollars, when the service itself says what it charged. */
  usd?: number;
  /** Tokens read, and tokens written. What a model writes while thinking is charged as writing, so it counts there too. */
  input?: number;
  output?: number;
  thinking?: number;
  /** Tokens read that the service still had from before. Usually part of `input`, and cheaper. */
  cached?: number;
  pictures?: number;
  /** Seconds of speech made, and characters spoken. */
  seconds?: number;
  characters?: number;
}

/** `usd` is null when it cannot be known, and `estimated` when it was worked out from list prices rather than given by the service. */
export interface Price { usd: number | null; estimated?: boolean }

/** One request in the studio's record of what AI has been used for. It never holds what was asked or answered. */
export interface UsageEntry extends Price {
  at: string;
  job: string;
  model: string;
  /** The name the service had in the studio at the time. Missing on entries from before the studio kept this record. */
  service?: string;
  /** The cartoon it was for. Missing for samples made to try a model. */
  project?: { id: string; name: string };
  /** Missing on entries from before. */
  used?: Omit<Used, 'usd'>;
  /** Did not give a usable answer, or was stopped, but may still have been charged. */
  ended?: 'failed' | 'cancelled';
  /** How many drawings it asked for, when that was more than one. */
  made?: number;
  /** How long the answer took. */
  ms?: number;
}

/** Why a service turns everything down for now, and not only the request at hand. */
export type Refusal = 'limited' | 'key' | 'credit' | 'unreachable';

/** What one request usually came to, in dollars, by job and then by model. Only for those asked often enough to tell. */
export type TypicalUse = Record<string, Record<string, number>>;

/** How many seconds one request usually took, by job and then by model. */
export type TypicalWait = Record<string, Record<string, number>>;

/** The outcome of one request. */
export type AiResult = Price & (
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
  /** The earlier picture is a first try of this very one, to be changed as the input says. */
  redo?: boolean;
  /** For a thing without a background: the plain colour to paint behind it, for models that cannot leave it out. */
  cutout?: string;
}
