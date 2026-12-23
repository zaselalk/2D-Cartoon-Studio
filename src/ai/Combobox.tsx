import { useId, useState } from 'react';

export interface Option { id: string; label: string; note?: string }

const SHOWN = 60;

/** A box to search a long list or type something that is not on it. */
export function Combobox({ label, value, options, placeholder, onPick }: {
  label: string; value: string; options: Option[]; placeholder?: string; onPick: (value: string) => void;
}) {
  const listId = useId();
  /** What is being typed, or null when the box just shows the value. */
  const [draft, setDraft] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const open = draft !== null;

  const words = (draft ?? '').toLowerCase().split(/\s+/).filter(Boolean);
  const found = open ? options.filter((o) => {
    const text = `${o.id} ${o.label} ${o.note ?? ''}`.toLowerCase();
    return words.every((w) => text.includes(w));
  }) : [];
  const shown = found.slice(0, SHOWN);
  const nameOf = (id: string) => options.find((o) => o.id === id)?.label ?? id;

  const close = () => { setDraft(null); setActive(-1); };
  const pick = (id: string) => {
    close();
    if (id && id !== value) onPick(id);
  };
  /** Leaving the box drops a half-typed search. Names no list can confirm are kept. */
  const settle = (sure: boolean) => {
    const typed = draft?.trim() ?? '';
    const exact = options.find((o) => o.id === typed || o.label === typed);
    if (exact) pick(exact.id);
    else if (typed && found.length === 0 && (sure || options.length === 0)) pick(typed);
    else close();
  };

  return (
    <div className="combo">
      <input
        type="text" role="combobox" aria-label={label} aria-expanded={open} aria-controls={listId} aria-autocomplete="list"
        aria-activedescendant={active >= 0 ? `${listId}-${active}` : undefined}
        spellCheck={false} autoComplete="off" maxLength={200} title={value}
        value={draft ?? nameOf(value)} placeholder={open && value ? nameOf(value) : placeholder}
        onFocus={() => setDraft('')}
        onClick={() => { if (!open) setDraft(''); }}
        onBlur={() => settle(false)}
        onChange={(e) => { setDraft(e.target.value); setActive(-1); }}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && open) {
            close();
          } else if (e.key === 'Enter') {
            if (active >= 0) pick(shown[active].id);
            else settle(true);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            if (!open) setDraft('');
            const next = Math.max(0, Math.min(shown.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1)));
            setActive(next);
            document.getElementById(`${listId}-${next}`)?.scrollIntoView({ block: 'nearest' });
          } else return;
          e.preventDefault();
        }}
      />
      {open && (
        <div className="combo-list" id={listId} role="listbox" aria-label={label} onPointerDown={(e) => e.preventDefault()} onMouseDown={(e) => e.preventDefault()}>
          {shown.map((o, i) => (
            <div
              key={o.id} id={`${listId}-${i}`} role="option" aria-selected={o.id === value} className={i === active ? 'active' : ''}
              onClick={() => pick(o.id)}
            >
              {o.label}
              {(o.note || o.id !== o.label) && <small>{[o.id !== o.label && o.id, o.note].filter(Boolean).join(' · ')}</small>}
            </div>
          ))}
          {found.length > SHOWN && <p className="note">{found.length - SHOWN} more. Type to narrow the list.</p>}
          {found.length === 0 && <p className="note">{words.length ? `Not on the list. Press Enter to use “${draft!.trim()}” anyway.` : 'This service does not list any. Type the name.'}</p>}
        </div>
      )}
    </div>
  );
}
