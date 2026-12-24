/** The frame of the settings: a heading with icon buttons that stays in sight, and parts that fold away. */
import { type ReactNode, useEffect, useState } from 'react';
import { Icon, type IconName } from '../Icon';
import { FileButton } from './fields';
import { type Action, Menu, type OpenMenu, under } from './Menu';

/** Actions as icon buttons. Those that lead to choices open a menu. */
export function ActionButtons({ actions, onMenu }: { actions: Action[]; onMenu: (menu: OpenMenu) => void }) {
  return actions.map(({ label, icon, run, choices, file, danger, disabled, on }) => {
    if (file) return <FileButton key={label} accept={file.accept} onFile={file.onFile} title={label}><Icon name={icon!} /></FileButton>;
    return (
      <button
        key={label} className={danger ? 'danger' : ''} title={label} aria-label={label} disabled={disabled} aria-haspopup={choices ? 'menu' : undefined} aria-pressed={on}
        onClick={(e) => (choices ? onMenu({ label, actions: choices, ...under(e.currentTarget) }) : run?.())}
      >
        <Icon name={icon!} />
      </button>
    );
  });
}

export function Toolbar({ label, actions }: { label: string; actions: Action[] }) {
  const [menu, setMenu] = useState<OpenMenu | null>(null);
  if (actions.length === 0) return null;
  return (
    <>
      <div className="toolbar" role="toolbar" aria-label={label}><ActionButtons actions={actions} onMenu={setMenu} /></div>
      {menu && <Menu menu={menu} onClose={() => setMenu(null)} />}
    </>
  );
}

export function Panel({ title, icon, actions = [], children }: { title: string; icon: IconName; actions?: Action[]; children: ReactNode }) {
  return (
    <section className="inspector panel" aria-label={`${title} settings`}>
      <header>
        <h2 className={icon}><Icon name={icon} />{title}</h2>
        <Toolbar label={`Change this ${title.toLowerCase()}`} actions={actions} />
      </header>
      {children}
    </section>
  );
}

const SECTIONS_KEY = 'studio-open-sections';
const readSections = (): Record<string, boolean | undefined> => {
  try {
    return JSON.parse(localStorage.getItem(SECTIONS_KEY) ?? '{}') ?? {};
  } catch {
    return {};
  }
};

/** A part of the settings that folds away, and stays that way for every element until it is opened again. */
export function Section({ id, title, note, closed = false, needed = false, className = '', children }: {
  id: string; title: string; /** What there is to know while it is folded. */ note?: string; /** Folded until it is first opened. */ closed?: boolean;
  /** Something in it was asked for, so it opens. */ needed?: boolean; className?: string; children: ReactNode;
}) {
  const [open, setOpen] = useState(() => needed || (readSections()[id] ?? !closed));
  useEffect(() => { if (needed) setOpen(true); }, [needed]);
  return (
    <details
      className={`section ${className}`} open={open}
      onToggle={(e) => {
        const next = e.currentTarget.open;
        if (next === open) return;
        setOpen(next);
        localStorage.setItem(SECTIONS_KEY, JSON.stringify({ ...readSections(), [id]: next }));
      }}
    >
      <summary><h3>{title}</h3>{note && !open && <small>{note}</small>}<Icon name="next" /></summary>
      {children}
    </details>
  );
}
