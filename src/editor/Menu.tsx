/** A small list of things to do, opened by a right-click or a button. */
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Icon, type IconName } from '../Icon';
import { FileButton } from './fields';

export interface Action {
  label: string;
  icon?: IconName;
  /** A second line that says more. */
  hint?: string;
  /** The one of its group in use now. */
  on?: boolean;
  danger?: boolean;
  disabled?: boolean;
  run?: () => void;
  /** Choosing it offers these instead of doing something. */
  choices?: Action[];
  /** Choosing it asks for a file. */
  file?: { accept: string; onFile: (file: File) => void };
}
export interface OpenMenu { label: string; actions: Action[]; x: number; y: number }

/** Where to open a menu that belongs to a button: under it. */
export const under = (button: Element): Pick<OpenMenu, 'x' | 'y'> => {
  const { left, bottom } = button.getBoundingClientRect();
  return { x: left, y: bottom + 4 };
};

const MARGIN = 8;

export function Menu({ menu, onClose }: { menu: OpenMenu; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const [inside, setInside] = useState<Action | null>(null);
  const actions = inside?.choices ?? menu.actions;
  const items = () => [...ref.current!.querySelectorAll<HTMLElement>('[data-item]:not(:disabled), .file input')];

  useLayoutEffect(() => {
    const box = ref.current!;
    // In the top layer nothing can cover it, and the browser closes it on Escape or a click elsewhere.
    if (!box.matches(':popover-open')) box.showPopover();
    const { width, height } = box.getBoundingClientRect();
    box.style.left = `${Math.max(MARGIN, Math.min(menu.x, innerWidth - width - MARGIN))}px`;
    box.style.top = `${Math.max(MARGIN, Math.min(menu.y, innerHeight - height - MARGIN))}px`;
  }, [menu, inside]);
  useEffect(() => { (items().find((b) => b.ariaChecked === 'true') ?? items()[0])?.focus(); }, [menu, inside]);

  const choose = (action: Action) => {
    if (action.choices) return setInside(action);
    onClose();
    action.run?.();
  };
  return (
    <div
      ref={ref} popover="auto" className="menu" role="menu" aria-label={inside?.label ?? menu.label}
      onToggle={(e) => { if (e.newState === 'closed') onClose(); }}
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.preventDefault()}
      onKeyDown={(e) => {
        const all = items();
        const now = all.indexOf(document.activeElement as HTMLElement);
        const to = e.key === 'ArrowDown' ? (now + 1) % all.length : e.key === 'ArrowUp' ? (now - 1 + all.length) % all.length
          : e.key === 'Home' ? 0 : e.key === 'End' ? all.length - 1 : -1;
        if (to >= 0) all[to]?.focus();
        else if (e.key === 'ArrowLeft' && inside) setInside(null);
        else if (e.key === 'Tab') onClose();
        else return;
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      {inside && <button className="back" onClick={() => setInside(null)}><Icon name="back" />{inside.label}</button>}
      {actions.map((action) => {
        const { label, icon, hint, on, danger, disabled, choices, file } = action;
        const text = <span><span>{label}</span>{hint && <small>{hint}</small>}</span>;
        if (file) {
          return (
            <FileButton key={label} accept={file.accept} onFile={(f) => { onClose(); file.onFile(f); }}>
              {icon && <Icon name={icon} />}{text}
            </FileButton>
          );
        }
        return (
          <button
            key={label} data-item role={on === undefined ? 'menuitem' : 'menuitemradio'} aria-checked={on} aria-haspopup={choices ? 'menu' : undefined}
            className={danger ? 'danger' : ''} disabled={disabled} onClick={() => choose(action)}
          >
            {on !== undefined ? <span className="tick">{on && <Icon name="check" />}</span> : icon && <Icon name={icon} />}
            {text}
            {choices && <Icon name="next" />}
          </button>
        );
      })}
    </div>
  );
}
