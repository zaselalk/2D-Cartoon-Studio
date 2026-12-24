import { useCallback } from 'react';
import { findClip } from '../document/edit';
import { estimateSpeech } from '../document/layout';
import type { Project } from '../document/schema';
import { needsOf } from './needs';
import { type Offers, useOffers } from './store';
import { costOf, unitCost } from './suggest';
import type { AiState } from './types';
import { choiceForItem, type Item, jobOfItem } from './work';

/** What making some items comes to with the models chosen for them, or null when a price is not known. */
export function priceOfItems(p: Project, { offers }: Pick<Offers, 'offers'>, items: Item[]): number | null {
  const needs = needsOf(p);
  let sum = 0;
  for (const item of items) {
    const { connection, model } = choiceForItem(p, item);
    if (connection === 'demo') continue;
    const job = jobOfItem(p, item);
    const offer = offers[job === 'voice' ? 'speech' : job === 'drawer' ? 'text' : 'image'].find((o) => o.connection.id === connection && o.model.id === model);
    if (!offer) return null;
    let usd: number | null;
    if (item.kind === 'voice') {
      const clip = findClip(p, item.sceneId, item.clipId);
      const text = clip?.type === 'dialogue' ? clip.versions[p.activeLanguage]?.text ?? '' : '';
      usd = costOf('voice', { ...needs, languages: [p.activeLanguage], letters: text.length, spoken: estimateSpeech(text) }, offer.model);
    } else usd = unitCost(job, needs, offer);
    if (usd === null) return null;
    sum += item.kind === 'clothes' ? usd * 2 : usd;
  }
  return sum;
}

export function usePriceOf(project: Project, ai: AiState): (items: Item[]) => number | null {
  const offers = useOffers(ai.connections);
  return useCallback((items) => priceOfItems(project, offers, items), [project, offers]);
}
