import { type ReactNode, useId, useState } from 'react';
import { Waits } from '../Busy';

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="f"><span>{label}</span>{children}</label>;
}

export function Choice<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: Record<T, string> | [T, string][]; onChange: (value: T) => void;
}) {
  const entries = Array.isArray(options) ? options : (Object.entries(options) as [T, string][]);
  return (
    <Field label={label}>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {entries.map(([key, text]) => <option key={key} value={key}>{text}</option>)}
      </select>
    </Field>
  );
}

interface Numbers { value: number; min: number; max: number; step?: number; onChange: (value: number) => void }

/** Lets you type freely and only passes on usable values. */
function NumberBox({ value, min, max, step = 0.1, onChange, label }: Numbers & { /** For when no visible label belongs to it. */ label?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      type="number" aria-label={label} min={min} max={max} step={step} value={draft ?? String(+value.toFixed(2))}
      onChange={(e) => {
        setDraft(e.target.value);
        const next = e.target.valueAsNumber;
        if (Number.isFinite(next) && next >= min && next <= max) onChange(next);
      }}
      onBlur={() => {
        // Out-of-range typing settles on the nearest allowed value.
        const next = Number(draft);
        if (draft !== null && draft.trim() !== '' && Number.isFinite(next) && (next < min || next > max)) {
          onChange(Math.min(max, Math.max(min, next)));
        }
        setDraft(null);
      }}
    />
  );
}

export function NumberField({ label, unit, ...numbers }: Numbers & { label: string; unit?: string }) {
  return <Field label={unit ? `${label} (${unit})` : label}><NumberBox {...numbers} /></Field>;
}

/** Drag it for a rough value, or type an exact one. */
export function Slider({ label, value, min, max, step, unit, percent, onChange }: Numbers & {
  label: string; step: number; unit?: string; /** Shows 1 as 100%. */ percent?: boolean;
}) {
  const id = useId();
  // Dragging in the picture can go further than the slider does.
  const [low, high] = [Math.min(min, value), Math.max(max, value)];
  const by = percent ? 100 : 1;
  return (
    <div className="f slider">
      <span>
        <label htmlFor={id}>{label}</label>
        <span className="amount">
          <NumberBox
            label={`${label}, as a number`} value={value * by} min={+(low * by).toFixed(2)} max={+(high * by).toFixed(2)} step={+(step * by).toFixed(2)}
            onChange={(v) => onChange(+(v / by).toFixed(4))}
          />
          {percent ? '%' : unit}
        </span>
      </span>
      <input id={id} type="range" min={low} max={high} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    </div>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <label className="toggle"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}

export function Color({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="color" title={label}><input type="color" value={value} onChange={(e) => onChange(e.target.value)} /><span>{label}</span></label>;
}

/** A button that opens the file picker. */
export function FileButton({ accept, waiting, onFile, children, className, title }: {
  accept: string; /** While a file is being added. */ waiting?: boolean; onFile: (file: File) => void; children: ReactNode; className?: string; /** Says what it does when it only shows an icon. */ title?: string;
}) {
  return (
    <label className={`file ${waiting === undefined ? '' : 'waits '}${className ?? ''}`} aria-busy={waiting} title={title}>
      {waiting === undefined ? children : <Waits waiting={waiting}>{children}</Waits>}
      <input
        type="file"
        aria-label={title}
        accept={accept}
        disabled={waiting}
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared so choosing the same file again still counts.
          e.target.value = '';
          if (file) onFile(file);
        }}
      />
    </label>
  );
}
