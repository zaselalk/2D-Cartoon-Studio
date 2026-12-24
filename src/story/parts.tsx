import type { AiState } from '../ai/types';
import type { Project } from '../document/schema';
import type { OpenProject } from '../projectStore';

export interface StepProps { open: OpenProject; project: Project; ai: AiState }

/** A text box as tall as its text. */
export function Lines({ value, label, onChange, max, placeholder }: { value: string; label: string; onChange: (value: string) => void; max: number; placeholder?: string }) {
  return (
    <textarea
      className="grows" rows={1} dir="auto" maxLength={max} aria-label={label} placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value.replace(/\n/g, ' '))}
    />
  );
}

export const plural = (n: number, one: string) => `${n} ${n === 1 ? one : `${one}s`}`;
