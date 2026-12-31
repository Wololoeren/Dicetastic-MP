"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** A button in the top bar with a small panel that drops down from it. A click elsewhere or Escape closes it. */
export default function Popover({ button, children, once }: { button: ReactNode; children: ReactNode; /** A choice closes it. */ once?: boolean }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    window.addEventListener("pointerdown", away);
    window.addEventListener("keydown", away);
    return () => {
      window.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", away);
    };
  }, [open]);
  return (
    <span className="popover" ref={box}>
      <button type="button" className="barButton" aria-expanded={open} onClick={() => setOpen(!open)}>{button}</button>
      {open && <span className="popoverBox panel" onClick={once ? (e) => (e.target as Element).closest("button") && setOpen(false) : undefined}>{children}</span>}
    </span>
  );
}
