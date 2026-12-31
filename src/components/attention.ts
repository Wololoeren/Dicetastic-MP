"use client";
import { useEffect } from "react";
import type { View } from "@/net/table";

/** Says in the title of the tab that the game waits for you, and lets a phone vibrate. iPhones can't do the latter. */
export function useAlert({ ask, g, you }: View, passing: boolean) {
  const need = !ask || passing ? null : ask.kind === "window" ? "Respond" : "Your turn";
  // Once for every event, and once for your whole turn.
  const event = need && ask && (ask.kind === "window" ? `w${ask.group}` : g.turn === you ? `t${g.phase}${g.round}` : `a${ask.id}`);
  useEffect(() => {
    if (!need) return;
    const before = document.title;
    document.title = `● ${need}! Dicetastic`;
    return () => { document.title = before; };
  }, [need]);
  useEffect(() => { if (event) navigator.vibrate?.(event[0] === "t" ? [90, 70, 90] : 60); }, [event]);
}

/** Keeps the screen of a phone on. The browser stops it whenever the page is hidden, so ask again after that. */
export function useAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null, over = false;
    const hold = async () => {
      if (document.visibilityState !== "visible") return;
      // Refused when the battery is low: then the screen goes off like always.
      const got = await navigator.wakeLock.request("screen").catch(() => null);
      if (over) void got?.release(); else lock = got;
    };
    void hold();
    document.addEventListener("visibilitychange", hold);
    return () => { over = true; document.removeEventListener("visibilitychange", hold); void lock?.release(); };
  }, [on]);
}

/**
 * Playing with the left hand on the keyboard: Space confirms or passes, Q says no, W passes until your turn, S suggests dice (all marked
 * with `data-key`), and the numbers choose a die, a card or an answer.
 */
export function useKeys() {
  useEffect(() => {
    let tabbed = false;
    const mouse = () => { tabbed = false; };
    const press = (e: KeyboardEvent) => {
      if (e.key === "Tab") tabbed = true;
      const t = e.target as Element;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat || document.querySelector("dialog[open]") || t.closest?.("input, select, textarea, .popover")) return;
      const space = e.key === " ";
      // Whoever moves over the buttons with Tab presses them with Space. After a mouse click the button only has the focus by accident.
      if (space && tabbed && t.closest?.("button, a")) return;
      const n = /^[1-9]$/.test(e.key) ? e.key : null;
      // Whatever lies over the table comes first.
      const open = document.querySelector(".picker") ?? document;
      const find = (s: string) => open.querySelector<HTMLButtonElement>(s);
      const b = n ? (open === document && find(`.diceRow > .die:nth-child(${n}):not(:disabled)`)) || find(`.cardRow > button:nth-child(${n}), .piles7 > button:nth-child(${n}), [data-choices] > button:nth-child(${n})`)
        : find(`[data-key="${space ? "Space" : e.key.toUpperCase().replace(/["\\]/g, "")}"]`);
      if (space) {
        // Otherwise the browser also presses the button that was clicked last.
        if (t.closest?.("button, a")) (t as HTMLElement).blur();
        // Nor should the table jump when there is nothing to confirm; the end screen may scroll.
        if (document.querySelector(".tray") && !document.querySelector(".tray .logo")) e.preventDefault();
      }
      if (!b || b.disabled) return;
      e.preventDefault();
      b.click();
    };
    window.addEventListener("keydown", press);
    window.addEventListener("pointerdown", mouse);
    return () => { window.removeEventListener("keydown", press); window.removeEventListener("pointerdown", mouse); };
  }, []);
}
