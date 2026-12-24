/** Whether AI draws a thing with shapes or paints it, with what each would cost. */
import { updateElement } from '../document/edit';
import { type AiJob, type Art, type ElementOf, JOB_KINDS, type Project } from '../document/schema';
import { keepScripted } from '../document/storyboard';
import type { OpenProject } from '../projectStore';
import { sameModel } from './ChooseModel';
import { artOf, needsOf, suggestionFor } from './needs';
import { useOffers } from './store';
import { inDollars, suggest, unitCost } from './suggest';
import type { AiState } from './types';

export const ARTS: Record<Art, string> = { drawn: 'Draw', painted: 'Paint' };
const JOB_OF: Record<Art, AiJob> = { drawn: 'drawer', painted: 'illustrator' };
export type ArtPrices = Record<Art, string>;

/** What one drawing and one painting cost with this cartoon's models, or with the suggested ones while none are chosen. */
export function useArtPrices(project: Project, ai: AiState): ArtPrices {
  const { offers } = useOffers(ai.connections);
  const needs = needsOf(project);
  const priceOf = (art: Art): string => {
    const job = JOB_OF[art];
    const listed = offers[JOB_KINDS[job]];
    const best = project.ai?.[job] ?? suggest(job, needs, listed, 'value');
    const choice = typeof best === 'string' ? undefined : 'choice' in best ? best.choice : best;
    if (choice?.connection === 'demo') return 'free';
    const offer = listed.find((o) => sameModel(choice, { connection: o.connection.id, model: o.model.id }));
    const usd = offer ? unitCost(job, needs, offer) : null;
    return usd === null ? '' : inDollars(usd);
  };
  return { drawn: priceOf('drawn'), painted: priceOf('painted') };
}

export function ArtButtons({ open, project, thing, prices }: { open: OpenProject; project: Project; thing: ElementOf<'thing'>; prices: ArtPrices }) {
  const now = artOf(project, thing);
  const set = (art: Art) => open.update((p) => updateElement(keepScripted(p, thing.id), thing.id, 'thing', (e) => {
    const { art: _, ...rest } = e;
    // Agreeing with the suggestion is not a choice, so it can still follow a new description.
    return suggestionFor(p, e).art === art ? rest : { ...rest, art };
  }));
  return (
    <span className="buttons arts" role="group" aria-label={`How ${thing.name || 'this'} is made`}>
      {(Object.keys(ARTS) as Art[]).map((art) => (
        <button
          key={art} type="button" className={now === art ? 'chosen' : ''} aria-pressed={now === art} onClick={() => set(art)}
          title={art === 'drawn' ? 'Made of simple shapes, which can be changed later in words' : 'A painting shows more detail, but has to be painted again to change it'}
        >
          {ARTS[art]}{prices[art] && <small>{prices[art]}</small>}
        </button>
      ))}
    </span>
  );
}
