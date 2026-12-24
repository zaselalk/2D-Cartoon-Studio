import type { ButtonHTMLAttributes, ReactNode } from 'react';

/** Swaps what a button says for a spinner without changing the size of the button. */
export const Waits = ({ waiting, children }: { waiting: boolean; children: ReactNode }) => (
  <>
    <span className="says">{children}</span>
    {waiting && <span className="spinner" />}
  </>
);

/** A button that shows it is waiting for an answer. It cannot be pressed again until there is one. */
export function WaitButton({ waiting, disabled, className = '', children, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { waiting: boolean }) {
  return <button {...rest} className={`${className} waits`} disabled={disabled || waiting} aria-busy={waiting}><Waits waiting={waiting}>{children}</Waits></button>;
}
