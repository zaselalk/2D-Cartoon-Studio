import { type ReactNode, useEffect, useRef } from 'react';
import { Icon } from './Icon';

/** A window over the page. Escape, the close button and clicking outside all close it. */
export function Dialog({ title, onClose, wide, children }: { title: string; onClose: () => void; wide?: boolean; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      aria-label={title}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onPointerDown={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="dialog">
        <header>
          <h2>{title}</h2>
          <button className="quiet" onClick={onClose} aria-label="Close" title="Close (Esc)"><Icon name="close" /></button>
        </header>
        {children}
      </div>
    </dialog>
  );
}
