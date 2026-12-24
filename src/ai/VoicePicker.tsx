/** Finds a voice by what is known about it and by how it sounds. */
import { createContext, type ReactNode, useContext, useEffect, useId, useState } from 'react';
import type { AiChoice } from '../document/schema';
import { Waits } from '../Busy';
import { Icon } from '../Icon';
import { playVoice, stopVoice, useHeard } from './hear';
import { languageName } from './languages';
import { sampleKey, sampleOf, sampleWords } from './samples';
import { useModels, useOffers } from './store';
import { costOf, inDollars } from './suggest';
import type { AiState, VoiceInfo } from './types';
import { exactDollars } from './usage';
import { type Gender, suitsLanguage, voiceFacts } from './voices';

/** What hearing a voice of a model for the first time comes to, in words. */
function useSamplePrice(ai: AiState, choice: AiChoice, language: string): string {
  const { offers } = useOffers(ai.connections, 'speech');
  if (ai.connections.find((c) => c.id === choice.connection)?.builtIn) return 'free';
  const model = offers.speech.find((o) => o.connection.id === choice.connection && o.model.id === choice.model)?.model;
  const words = sampleWords(language);
  const usd = model ? costOf('voice', { lines: 1, letters: words.length, spoken: 4, speakers: 1, scenes: 1, languages: [language], places: 0, things: 0, drawn: 0, painted: 0, shape: '9:16' }, model) : null;
  return usd === null ? 'price not known' : inDollars(usd);
}

/** Plays a sentence in one voice. Only the first time is a request; after that it comes from this computer. */
export function Hear({ ai, choice, language, children }: { ai: AiState; choice: AiChoice; language: string; children?: ReactNode }) {
  const { known, now } = useHeard();
  const place = useContext(Place);
  const price = useSamplePrice(ai, choice, language);
  const connection = ai.connections.find((c) => c.id === choice.connection);
  if (!connection || !choice.voice) return null;
  const sample = sampleOf(connection, choice, language);
  const key = sampleKey(sample);
  const state = now?.key === key ? now.state : null;
  const free = connection.builtIn || known.has(key);
  const says = state === 'playing' ? 'Stop' : free ? 'Listen. Free' : `Listen. One request, ${price}. Free after that, in every cartoon`;
  return (
    <button
      type="button" className={`hear ${free ? '' : 'costs'} waits`} aria-busy={state === 'waiting'} title={state === 'waiting' ? 'Press to stop waiting' : says} aria-label={`${says}: ${choice.voice}`}
      onClick={() => { if (state) stopVoice(); else void playVoice(sample, choice, place); }}
    >
      <Waits waiting={state === 'waiting'}><Icon name={state === 'playing' ? 'pause' : 'play'} />{children}</Waits>
    </button>
  );
}

const Place = createContext('');
/** Says in one place what came of listening to any of the voices inside it. */
export function Hearing({ children }: { children: ReactNode }) {
  const [outer, id] = [useContext(Place), useId()];
  const { error, paid } = useHeard();
  if (outer) return children;
  return (
    <Place value={id}>
      {children}
      {error?.place === id && <p className="bad" role="alert">{error.text}</p>}
      {paid?.place === id && <p className="note" role="status">{paid.usd === null ? 'The price of that is not known' : `That cost ${paid.estimated ? 'about ' : ''}${exactDollars(paid.usd)}`}. Hearing it again is free.</p>}
    </Place>
  );
}

const FILTERS: [Gender | 'all', string][] = [['all', 'All'], ['female', 'Female'], ['male', 'Male']];
const SHOWN = 60;

export function VoicePicker({ ai, choice, language, idea, onPick }: {
  ai: AiState; choice: AiChoice; language: string; /** The one that suits best. */ idea?: string; onPick: (voice: string) => void;
}) {
  const { value: models } = useModels(choice.connection, 'speech');
  const voices = models?.find((m) => m.id === choice.model)?.voices;
  const [open, setOpen] = useState(false);
  const [gender, setGender] = useState<Gender | 'all'>('all');
  const [search, setSearch] = useState('');
  const [every, setEvery] = useState(false);
  const price = useSamplePrice(ai, choice, language);
  const paidFor = !ai.connections.find((c) => c.id === choice.connection)?.builtIn;
  useEffect(() => stopVoice, []);
  const now = voices?.find((v) => v.id === choice.voice);

  if (models && !voices) {
    return (
      <Hearing>
        <div className="voice-now">
        <input type="text" aria-label="Voice name" placeholder="Voice name" maxLength={200} spellCheck={false} defaultValue={choice.voice ?? ''} key={choice.model} onBlur={(e) => { const v = e.target.value.trim(); if (v && v !== choice.voice) onPick(v); }} />
        <Hear ai={ai} choice={choice} language={language} />
        <p className="note">This service does not list its voices. Its documentation says what they are called.</p>
        </div>
      </Hearing>
    );
  }
  const words = search.toLowerCase().split(/\s+/).filter(Boolean);
  const text = (v: VoiceInfo) => ` ${v.id} ${v.name ?? ''} ${voiceFacts(v)}`.toLowerCase();
  const suits = (voices ?? []).filter((v) => every || suitsLanguage(v, language));
  // "male" is part of "female", so words count from their beginning.
  const matching = suits.filter((v) => words.every((w) => text(v).includes(` ${w}`)));
  const found = matching.filter((v) => gender === 'all' || v.gender === gender).toSorted((a, b) => Number(b.id === idea) - Number(a.id === idea));
  const others = (voices?.length ?? 0) - (voices ?? []).filter((v) => suitsLanguage(v, language)).length;
  const unknown = matching.filter((v) => !v.gender).length;
  return (
    <Hearing>
    <div className="voice-picker">
      <div className="voice-now">
        <button type="button" className="current" aria-expanded={open} onClick={() => setOpen(!open)}>
          <b>{now?.name ?? choice.voice ?? 'Choose a voice'}</b>{now && <small>{voiceFacts(now)}</small>}
        </button>
        <Hear ai={ai} choice={choice} language={language} />
      </div>
      {open && (
        <div className="voice-list">
          <div className="find">
            <div className="chips" role="group" aria-label="Which voices">
              {FILTERS.map(([key, label]) => <button type="button" key={key} className={gender === key ? 'chosen' : ''} aria-pressed={gender === key} onClick={() => setGender(key)}>{label}</button>)}
            </div>
            <input type="search" aria-label="Search voices" placeholder="Warm, deep, British…" value={search} spellCheck={false} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <ul>
            {found.slice(0, SHOWN).map((v) => (
              <li key={v.id} className={v.id === choice.voice ? 'chosen' : ''}>
                <button type="button" aria-current={v.id === choice.voice || undefined} onClick={() => { onPick(v.id); setOpen(false); }}>
                  <b>{v.name ?? v.id}</b>{v.id === idea && <em>Suggested</em>}<small>{voiceFacts(v)}</small>
                </button>
                <Hear ai={ai} choice={{ ...choice, voice: v.id }} language={language} />
              </li>
            ))}
          </ul>
          {!models && <p className="note" role="status">Loading voices…</p>}
          {models && found.length === 0 && <p className="note">No voice fits that.</p>}
          {found.length > SHOWN && <p className="note">{found.length - SHOWN} more. Search to narrow the list.</p>}
          {gender !== 'all' && unknown > 0 && <p className="note">The service does not say of {unknown} more whether they are female or male.</p>}
          {paidFor && <p className="note">Listening to a new voice is one request, {price}. After that it is free, in every cartoon.</p>}
          {others > 0 && (
            <button type="button" className="link" onClick={() => setEvery(!every)}>{every ? `Only voices for ${languageName(language)}` : `Show ${others} more made for other languages`}</button>
          )}
        </div>
      )}
    </div>
    </Hearing>
  );
}
