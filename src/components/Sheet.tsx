"use client";
import { useEffect, useRef, type ReactNode } from "react";

/** A dialog over the game. */
export default function Sheet({ title, children, foot, onClose }: { title: string; children: ReactNode; foot?: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    ref.current?.showModal();
    // The browser scrolls to the first button, which is below the cards on a phone.
    ref.current?.scrollTo(0, 0);
    ref.current?.firstElementChild?.scrollTo(0, 0);
  }, []);
  return (
    <dialog ref={ref} className="sheet panel" onClose={onClose} onClick={(e) => e.target === ref.current && ref.current.close()}>
      <div className="sheetInner">
        <h2 className="sectionTitle"><span>{title}</span></h2>
        {children}
        <div className="heroActions">{foot}<button type="button" className="btnGhost" onClick={() => ref.current?.close()}>Close</button></div>
      </div>
    </dialog>
  );
}
