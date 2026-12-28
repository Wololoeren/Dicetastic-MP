"use client";
import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";
import type { Levels } from "./audio";

/** The speaker button and the two sliders that drop down from it. */
export default function Volume({ volume, onChange, test }: { volume: Levels; onChange: (v: Levels) => void; test: () => void }) {
  const [open, setOpen] = useState(false);
  const before = useRef<Levels>({ music: 0.5, effects: 0.5 });
  const on = volume.music > 0 || volume.effects > 0;
  const mute = () => { if (on) before.current = volume; onChange(on ? { ...volume, music: 0, effects: 0 } : before.current); };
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

  const slider = (key: keyof Levels, name: string, done?: () => void) => (
    <label>
      <span>{name}<b>{Math.round(volume[key] * 100)}%</b></span>
      <input type="range" min={0} max={100} step={5} value={Math.round(volume[key] * 100)}
        onChange={(e) => onChange({ ...volume, [key]: Number(e.target.value) / 100 })} onPointerUp={done} onKeyUp={done} />
    </label>
  );
  return (
    <span className="volume" ref={box}>
      <button type="button" className="barButton" aria-expanded={open} onClick={() => setOpen(!open)}>
        <Icon name={on ? "sound" : "mute"} label="Volume" />
      </button>
      {open && <span className="volumeBox panel">{slider("music", "Music")}{slider("effects", "Effects", test)}<button type="button" className="barButton" onClick={mute}>{on ? "Mute" : "Unmute"}</button></span>}
    </span>
  );
}
