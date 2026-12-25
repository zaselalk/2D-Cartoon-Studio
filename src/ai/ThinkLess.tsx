import type { AiChoice } from '../document/schema';
import { hasLess } from './choices';
import type { ModelInfo } from './types';

/** Lets a model think less than it would by itself, where the service offers that. */
export function ThinkLess({ choice, model, onChange }: { choice: AiChoice; model: ModelInfo | undefined; onChange: (choice: AiChoice) => void }) {
  if (!hasLess(choice, model)) return null;
  const { think, ...rest } = choice;
  return (
    <label className="think-less">
      <input type="checkbox" checked={think === 'less'} onChange={(e) => onChange(e.target.checked ? { ...rest, think: 'less' } : rest)} />
      <span>Think less <small>Quicker and usually cheaper, but the result may be weaker</small></span>
    </label>
  );
}
