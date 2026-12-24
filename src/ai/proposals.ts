/**
 * Drawings AI has made that wait for a Keep or Discard. They are paid for, so
 * they last until answered, also when the page is loaded again.
 */
import { useSyncExternalStore } from 'react';
import { z } from 'zod';
import { drawingSchema } from '../document/drawing';
import { partSchema } from '../document/parts';
import type { OpenProject } from '../projectStore';

const proposalSchema = z.object({
  drawing: drawingSchema,
  /** The drawing it was asked to change. Null for a new one. */
  from: drawingSchema.nullable(),
  /** What was asked for, to try again with other words. */
  wish: z.string(),
  /** For what a character wears: all there is to it but the drawing. */
  part: partSchema.omit({ drawing: true }).optional(),
});
export type Proposal = z.infer<typeof proposalSchema>;

const keyOf = (open: OpenProject, elementId: string) => `drawing/${open.getState().project.id}/${elementId}`;

class Proposals {
  private readonly known = new Map<string, Proposal | null>();
  private readonly listeners = new Set<() => void>();
  constructor(private readonly open: OpenProject) {}

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };

  get(elementId: string): Proposal | null {
    let found = this.known.get(elementId);
    if (found === undefined) {
      try {
        found = proposalSchema.parse(JSON.parse(sessionStorage.getItem(keyOf(this.open, elementId)) ?? 'null'));
      } catch {
        found = null;
      }
      this.known.set(elementId, found);
    }
    return found;
  }

  set(elementId: string, proposal: Proposal | null): void {
    this.known.set(elementId, proposal);
    try {
      if (proposal) sessionStorage.setItem(keyOf(this.open, elementId), JSON.stringify(proposal));
      else sessionStorage.removeItem(keyOf(this.open, elementId));
    } catch {
      // Without room to store it, it still lasts as long as the page.
    }
    this.listeners.forEach((l) => l());
  }
}

const all = new WeakMap<OpenProject, Proposals>();
export function proposalsOf(open: OpenProject): Proposals {
  let proposals = all.get(open);
  if (!proposals) all.set(open, proposals = new Proposals(open));
  return proposals;
}

export function useProposal(open: OpenProject, elementId: string): Proposal | null {
  const proposals = proposalsOf(open);
  return useSyncExternalStore(proposals.subscribe, () => proposals.get(elementId));
}
