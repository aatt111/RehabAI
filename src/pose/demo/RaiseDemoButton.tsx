import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './demo.css';

const RaiseDemo = lazy(() => import('./RaiseDemo'));

export default function RaiseDemoButton({ onCapture, captureLabel }: { onCapture: () => void; captureLabel?: string }) {
  const [open, setOpen] = useState(false);
  const entry = useRef<HTMLButtonElement>(null);
  const restoreFocus = useRef(false);

  // Wait for the modal to release the inert page, including on Safari where a
  // clicked button may never have received focus before showModal().
  useLayoutEffect(() => {
    if (!open && restoreFocus.current) {
      entry.current?.focus({ preventScroll: true });
      restoreFocus.current = false;
    }
  }, [open]);

  return <>
    <button ref={entry} className="raise-demo-entry" aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" /><path d="M10 8l6 4-6 4z" />
      </svg>
      查看动作示范
    </button>
    {open && createPortal(<Suspense fallback={<span role="status" className="raise-loading">正在载入示范…</span>}>
      <RaiseDemo captureLabel={captureLabel} onExit={() => {
        restoreFocus.current = true;
        setOpen(false);
      }} onCapture={() => {
        setOpen(false);
        onCapture();
      }} />
    </Suspense>, document.body)}
  </>;
}
