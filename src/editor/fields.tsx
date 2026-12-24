import { type ReactNode, useState } from 'react';
import { Icon, type IconName } from '../Icon';

export function Panel({ title, icon, children }: { title: string; icon: IconName; children: ReactNode }) {
  return (
    <section className="inspector panel" aria-label={`${title} settings`}>
      <h2 className={icon}><Icon name={icon} />{title}</h2>
      {children}
    </section>
  );
}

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

/** A number box that lets you type freely and only passes on usable values. */
export function NumberField({ label, value, min, max, step = 0.1, unit, onChange }: {
  label: string; value: number; min: number; max: number; step?: number; unit?: string; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Field label={unit ? `${label} (${unit})` : label}>
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={draft ?? String(+value.toFixed(2))}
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
    </Field>
  );
}

export function Slider({ label, value, min, max, step, onChange }: {
  label: string; value: number; min: number; max: number; step: number; onChange: (value: number) => void;
}) {
  return (
    <Field label={label}>
      <input
        type="range" min={Math.min(min, value)} max={Math.max(max, value)} step={step} value={value}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </Field>
  );
}

export function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) {
  return <label className="toggle"><input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
}

export function Color({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return <label className="color"><input type="color" value={value} onChange={(e) => onChange(e.target.value)} />{label}</label>;
}

/** A button that opens the file picker. */
export function FileButton({ accept, disabled, onFile, children, className, title }: {
  accept: string; disabled?: boolean; onFile: (file: File) => void; children: ReactNode; className?: string; /** Says what it does when it only shows an icon. */ title?: string;
}) {
  return (
    <label className={`file ${className ?? ''}`} aria-disabled={disabled} title={title}>
      {children}
      <input
        type="file"
        aria-label={title}
        accept={accept}
        disabled={disabled}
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
