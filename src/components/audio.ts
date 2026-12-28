"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { asset } from "@/lib/assets";

export type Track = "title" | "lobby" | "battle1" | "battle2" | "showdown";
export type Sound = "dice" | "hit" | "hurt" | "block" | "heal" | "card";
export type Line = "your-turn" | "rollover" | "overcharge" | "fight" | "victory" | "defeat" | "draw";
export interface Levels { music: number; effects: number }
const KEY = "dicetastic-mp-volume";
const DEFAULT: Levels = { music: 0.6, effects: 0.7 };
/** Ears judge loudness by ratio, so a squared slider feels even from end to end. */
const gain = (slider: number) => slider * slider;

function load(): Levels {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null");
    const ok = (n: unknown): n is number => typeof n === "number" && n >= 0 && n <= 1;
    return ok(v?.music) && ok(v?.effects) ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

/** Loops one track at a time and fades between them. Browsers only allow sound after a click, so it waits for one. */
export function useAudio(track: Track) {
  const [volume, set] = useState(DEFAULT);
  const players = useRef(new Map<Track, HTMLAudioElement>());
  const sounds = useRef(new Map<Sound | Line, HTMLAudioElement>());
  const levels = useRef(DEFAULT);

  useEffect(() => {
    levels.current = load();
    set(levels.current);
  }, []);

  useEffect(() => {
    const all = players.current;
    let now = all.get(track);
    if (!now) {
      now = new Audio(asset(`/music/${track}.mp3`));
      now.loop = true;
      now.preload = "none";
      now.volume = 0;
      all.set(track, now);
    }
    const current = now;
    const start = () => {
      if (levels.current.music && !document.hidden && current.paused) current.play().catch(() => {});
    };
    const hush = () => (document.hidden ? all.forEach((p) => p.pause()) : start());
    start();
    window.addEventListener("pointerdown", start);
    window.addEventListener("keydown", start);
    document.addEventListener("visibilitychange", hush);
    const fade = setInterval(() => {
      for (const p of all.values()) {
        const goal = p === current ? gain(levels.current.music) : 0;
        const gap = goal - p.volume;
        p.volume = Math.max(0, Math.min(1, p.volume + Math.sign(gap) * Math.min(0.03, Math.abs(gap))));
        if (!p.volume && !goal && !p.paused) p.pause();
      }
    }, 60);
    return () => {
      clearInterval(fade);
      window.removeEventListener("pointerdown", start);
      window.removeEventListener("keydown", start);
      document.removeEventListener("visibilitychange", hush);
    };
  }, [track]);

  // Leaving the page for good: stop everything.
  useEffect(() => {
    const all = players.current;
    return () => all.forEach((p) => p.pause());
  }, []);

  const setVolume = useCallback((v: Levels) => {
    levels.current = v;
    localStorage.setItem(KEY, JSON.stringify(v));
    set(v);
    // Turned up from silence: the music was paused, so start it again.
    const current = players.current.get(track);
    if (v.music && current?.paused) current.play().catch(() => {});
  }, [track]);

  const play = useCallback((name: Sound | Line, folder: "sfx" | "voice" = "sfx") => {
    const level = gain(levels.current.effects);
    if (!level) return;
    let a = sounds.current.get(name);
    if (!a) sounds.current.set(name, (a = new Audio(asset(`/${folder}/${name}.mp3`))));
    a.volume = level;
    a.currentTime = 0;
    a.play().catch(() => {});
  }, []);

  return { volume, setVolume, play };
}
