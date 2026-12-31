"use client";
/**
 * A table over WebRTC. The host's browser runs the game (table.ts); the others hold a data channel to it. PeerJS' free
 * public broker only introduces the browsers to each other: the code is the host's address there.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { DataConnection, Peer } from "peerjs";
import type { Answer, LogLine } from "@/game/types";
import { AUTO_DEFAULT, DEFAULT_OPTIONS, knownOptions, SAVE_VERSION, Table, type Options, type Save, type Seat, type View } from "./table";

const PREFIX = "dicetastic-mp-v1-";
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const SAVE_KEY = "dicetastic-mp-host";
const NAME_KEY = "dicetastic-mp-name";
const TOKEN_KEY = "dicetastic-mp-token";
const LAST_KEY = "dicetastic-mp-last";
const OPTIONS_KEY = "dicetastic-mp-options";
const PING = 4000;
/** Without a sign of life for this long, somebody counts as disconnected and a bot fills in. */
const GONE = 15000;

/** What players can say without a chat. Others only get the number, so nobody can send anything else. */
export const EMOTES: [face: string, name: string][] = [["👍", "Nice"], ["😂", "Haha"], ["😱", "Oh no"], ["😡", "Grr"], ["😭", "Why me"], ["🍀", "Good luck"], ["🎯", "You're next"], ["❤️", "Thank you"]];
const EMOTE_SHOWN = 3500, EMOTE_REST = 1200;
export interface Emote { n: number; seat: number; e: number }

export interface Lobby { code: string; you: number; seats: Pick<Seat, "name" | "kind" | "online">[]; options: Options; started: boolean }
type ToHost =
  | { t: "hello"; name: string; token: string }
  | { t: "answer"; group: number; a: Answer }
  | { t: "play"; a: Answer }
  | { t: "seat"; seat: number }
  | { t: "auto"; cls: string; on: boolean }
  | { t: "log" }
  | { t: "emote"; e: number }
  | { t: "ping" }
  | { t: "bye" };
type ToClient = { t: "lobby"; lobby: Lobby } | { t: "view"; view: View } | { t: "log"; lines: LogLine[] } | { t: "emote"; seat: number; e: number } | { t: "sorry"; why: string } | { t: "ended" } | { t: "pong" };

/** Messages travel as JSON text: PeerJS' own format would turn every `undefined` of the game into `null`. */
const pack = (m: ToHost | ToClient) => JSON.stringify(m);
function unpack<T>(raw: unknown): T | null {
  try { const m = JSON.parse(String(raw)); return m && typeof m === "object" ? m : null; } catch { return null; }
}

export type Phase = "home" | "opening" | "lobby" | "game";
export interface Session {
  phase: Phase;
  host: boolean;
  lobby: Lobby | null;
  view: View | null;
  /** When the view arrived, for the clock. */
  at: number;
  error: string | null;
  /** The connection to the host is lost and being rebuilt. */
  lost: boolean;
  saved: { code: string; round?: string } | null;
  last: string | null;
  name: string;
  /** A game against bots with explanations, only in this browser. */
  practice: boolean;
  emotes: Emote[];
}
const START: Session = { phase: "home", host: false, lobby: null, view: null, at: 0, error: null, lost: false, saved: null, last: null, name: "", practice: false, emotes: [] };

const store = {
  get(k: string) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k: string, v: string | null) { try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch { /* private mode: go on without */ } },
};
const randomInts = (n: number) => crypto.getRandomValues(new Uint32Array(n));
const newCode = () => [...randomInts(5)].map((x) => LETTERS[x % LETTERS.length]).join("");
const cleanName = (s: unknown) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, 16) : "") || "Player";
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);
/** One per tab, so two tabs of the same browser can sit at the same table, and a reload keeps its seat. */
function token() {
  try {
    let t = sessionStorage.getItem(TOKEN_KEY);
    if (!t) sessionStorage.setItem(TOKEN_KEY, (t = [...randomInts(4)].map((x) => x.toString(36)).join("")));
    return t;
  } catch { return [...randomInts(4)].join(""); }
}
function readSave(): Save | null {
  try {
    const s = JSON.parse(store.get(SAVE_KEY) ?? "null") as Save | null;
    return s?.v === SAVE_VERSION && Array.isArray(s.log) && s.seats?.length === 6 ? s : null;
  } catch { return null; }
}

export function useSession() {
  const [state, setState] = useState<Session>(START);
  const patch = useCallback((p: Partial<Session>) => setState((s) => ({ ...s, ...p })), []);
  const peer = useRef<Peer | null>(null);
  const table = useRef<Table | null>(null);
  const seatOf = useRef(new Map<DataConnection, { seat: number; seen: number }>());
  const up = useRef<DataConnection | null>(null);
  /** Takes the log when the host sends it. */
  const asked = useRef<((lines: LogLine[] | null) => void) | null>(null);
  /** Changes whenever we leave, so late callbacks of an old connection do nothing. */
  const life = useRef(0);
  const timers = useRef<ReturnType<typeof setInterval>[]>([]);
  const training = useRef(false);
  const emoted = useRef({ n: 0, last: new Map<number, number>() });
  /** The table we are at, to go back to it after `npm run dev` has replaced the code under a running game. */
  const at = useRef<{ name: string; code?: string } | null>(null);

  useEffect(() => {
    const s = readSave();
    patch({ name: store.get(NAME_KEY) ?? "", saved: s && s.log.length ? { code: s.code } : null, last: store.get(LAST_KEY) });
  }, [patch]);

  const close = useCallback(() => {
    life.current++;
    training.current = false;
    timers.current.forEach(clearInterval);
    timers.current = [];
    table.current?.stop();
    table.current = null;
    seatOf.current.clear();
    up.current = null;
    peer.current?.destroy();
    peer.current = null;
  }, []);
  useEffect(() => () => close(), [close]);

  const home = useCallback((error: string | null = null) => {
    close();
    at.current = null;
    const s = readSave();
    setState({ ...START, name: store.get(NAME_KEY) ?? "", error, saved: s && s.log.length ? { code: s.code } : null, last: store.get(LAST_KEY) });
  }, [close]);

  /* ---------------------------------------------------------------- host */

  const lobbyFor = (t: Table, you: number): Lobby => ({ code: t.code, you, options: t.options, started: t.started, seats: t.seats.map(({ name, kind, online }) => ({ name, kind, online })) });
  const send = (c: DataConnection, m: ToClient) => { if (c.open) c.send(pack(m)); };

  const publish = useCallback(() => {
    const t = table.current;
    if (!t) return;
    const mine = t.seats.findIndex((s) => s.token === token());
    for (const [c, { seat }] of seatOf.current) send(c, t.started ? { t: "view", view: t.view(seat) } : { t: "lobby", lobby: lobbyFor(t, seat) });
    patch({ phase: t.started ? "game" : "lobby", lobby: lobbyFor(t, mine), view: t.started ? t.view(mine) : null, at: Date.now() });
    // A practice game doesn't replace a real one that can be continued.
    if (!training.current) store.set(SAVE_KEY, t.started && (!t.over || t.cup) ? JSON.stringify(t.save()) : null);
  }, [patch]);

  const show = useCallback((seat: number, e: number) => {
    if (!EMOTES[e]) return;
    const n = ++emoted.current.n;
    setState((s) => ({ ...s, emotes: [...s.emotes.filter((x) => x.seat !== seat), { n, seat, e }] }));
    setTimeout(() => setState((s) => ({ ...s, emotes: s.emotes.filter((x) => x.n !== n) })), EMOTE_SHOWN);
  }, []);
  /** On the host: passes it on to everybody, but not faster than people can look. */
  const tell = useCallback((seat: number, e: number) => {
    const { last } = emoted.current, now = Date.now();
    if (!Number.isInteger(e) || !EMOTES[e] || now - (last.get(seat) ?? 0) < EMOTE_REST) return;
    last.set(seat, now);
    for (const c of seatOf.current.keys()) send(c, { t: "emote", seat, e });
    show(seat, e);
  }, [show]);

  const arrive = useCallback((c: DataConnection, m: Extract<ToHost, { t: "hello" }>) => {
    const t = table.current;
    if (!t || typeof m.token !== "string") return;
    const name = cleanName(m.name);
    let seat = t.seats.findIndex((s) => s.kind === "human" && s.token === m.token);
    // Back on another device, or in a new tab: the name tells whose seat it was.
    if (seat < 0) seat = t.seats.findIndex((s) => s.kind === "human" && !s.online && s.name === name);
    if (seat < 0) seat = t.seats.findIndex((s) => s.kind === "open");
    // The game has begun: a newcomer takes over from a bot, their namesake if there is one.
    if (seat < 0) seat = t.seats.findIndex((s) => s.kind === "bot" && s.name.toLowerCase() === name.toLowerCase());
    if (seat < 0) seat = t.seats.findIndex((s) => s.kind === "bot");
    if (seat < 0) { send(c, { t: "sorry", why: "This table is full." }); setTimeout(() => c.close(), 500); return; }
    for (const [old, s] of seatOf.current) if (s.seat === seat && old !== c) { seatOf.current.delete(old); old.close(); }
    t.seats[seat] = { ...t.seats[seat], name, kind: "human", token: m.token, online: true, auto: t.seats[seat].auto.length ? t.seats[seat].auto : [...AUTO_DEFAULT] };
    seatOf.current.set(c, { seat, seen: Date.now() });
    t.refresh();
  }, []);
  const depart = useCallback((c: DataConnection) => {
    const s = seatOf.current.get(c), t = table.current;
    if (!s || !t) return;
    seatOf.current.delete(c);
    if (t.started) t.seats[s.seat].online = false;
    else t.seats[s.seat] = { name: "", kind: "open", online: false, auto: [...AUTO_DEFAULT] };
    t.refresh();
  }, []);

  const openHost = useCallback(async (name: string, save?: Save) => {
    close();
    at.current = { name };
    const me = life.current;
    store.set(NAME_KEY, name);
    patch({ ...START, name, phase: "opening", host: true });
    const { Peer } = await import("peerjs");
    let tries = 0;
    const open = (code: string) => {
      if (me !== life.current) return;
      const p = new Peer(PREFIX + code);
      peer.current = p;
      p.on("open", () => {
        if (me !== life.current || table.current) return;
        const t = (table.current = new Table(code, publish, save));
        if (!save) { try { t.options = knownOptions(JSON.parse(store.get(OPTIONS_KEY) ?? "null")); } catch { /* start with the normal ones */ } }
        const old = t.seats.findIndex((s) => s.token === token());
        // Resumed from another tab: the host's old seat has their name, or is the one that was saved first.
        const named = t.seats.findIndex((s) => s.kind === "human" && s.name === cleanName(name));
        const seat = old >= 0 ? old : named >= 0 ? named : save ? Math.max(0, t.seats.findIndex((s) => s.kind === "human")) : 0;
        t.seats[seat] = { ...t.seats[seat], name: cleanName(name), kind: "human", token: token(), online: true };
        if (save) t.resume(); else publish();
      });
      p.on("connection", (c) => {
        c.on("data", (raw) => {
          const m = unpack<ToHost>(raw), t = table.current;
          if (me !== life.current || !t || !m) return;
          if (m.t === "hello") return arrive(c, m);
          const s = seatOf.current.get(c);
          if (!s) return;
          s.seen = Date.now();
          if (m.t === "ping") send(c, { t: "pong" });
          if (m.t === "log") send(c, { t: "log", lines: t.story(s.seat) });
          if (m.t === "answer") t.answer(s.seat, m.group, m.a);
          if (m.t === "play") t.interrupt(s.seat, m.a);
          if (m.t === "emote" && t.started) tell(s.seat, m.e);
          if (m.t === "auto") t.setAuto(s.seat, m.cls, !!m.on);
          if (m.t === "bye") { depart(c); c.close(); }
          if (m.t === "seat" && !t.started && t.seats[m.seat]?.kind === "open") {
            [t.seats[m.seat], t.seats[s.seat]] = [t.seats[s.seat], t.seats[m.seat]];
            s.seat = m.seat;
            publish();
          }
        });
        c.on("close", () => depart(c));
        c.on("error", () => depart(c));
      });
      // Lost the broker, not the players: ask it again so that others can still join.
      p.on("disconnected", () => { if (me === life.current && !p.destroyed) setTimeout(() => { if (me === life.current && p.disconnected && !p.destroyed) p.reconnect(); }, 2000); });
      p.on("error", (e) => {
        if (me !== life.current || table.current) return;
        p.destroy();
        if (e.type === "unavailable-id" && tries++ < 25) {
          // After a reload the broker still holds the old address for a moment.
          if (save) { patch({ error: "Waiting for the old connection to close…" }); setTimeout(() => open(code), 3000); }
          else open(newCode());
        } else home("Could not reach the connection service. Check your internet connection and try again.");
      });
    };
    open(save?.code ?? newCode());
    timers.current.push(setInterval(() => { for (const [c, s] of [...seatOf.current]) if (Date.now() - s.seen > GONE) { depart(c); c.close(); } }, 3000));
  }, [arrive, close, depart, home, patch, publish, tell]);

  /** Alone against bots, without a connection and without clocks. */
  const practice = useCallback((name: string) => {
    close();
    at.current = null;
    training.current = true;
    store.set(NAME_KEY, name);
    patch({ ...START, name, phase: "opening", host: true, practice: true });
    const t = (table.current = new Table("", publish));
    t.options = { ...DEFAULT_OPTIONS, react: 0, think: 0, suggest: 1 };
    t.seats[0] = { ...t.seats[0], name, kind: "human", token: token(), online: true };
    t.start(randomInts(1)[0]);
  }, [close, patch, publish]);

  /* -------------------------------------------------------------- client */

  const join = useCallback(async (rawCode: string, name: string) => {
    const code = cleanCode(rawCode);
    close();
    at.current = { name, code };
    const me = life.current;
    store.set(NAME_KEY, name);
    patch({ ...START, name, phase: "opening" });
    const { Peer } = await import("peerjs");
    let seen = 0, joined = false, since = Date.now(), busy = false;
    const connect = () => {
      if (me !== life.current || busy) return;
      busy = true;
      since = Date.now();
      peer.current?.destroy();
      const p = new Peer();
      peer.current = p;
      p.on("open", () => {
        if (me !== life.current) return p.destroy();
        const c = p.connect(PREFIX + code, { reliable: true });
        up.current = c;
        c.on("open", () => { seen = Date.now(); c.send(pack({ t: "hello", name, token: token() })); });
        c.on("data", (raw) => {
          if (me !== life.current || up.current !== c) return;
          const m = unpack<ToClient>(raw);
          if (!m) return;
          seen = Date.now();
          if (m.t === "sorry") return home(m.why);
          if (m.t === "ended") return home("The host has closed the table.");
          if (m.t === "pong") return;
          if (m.t === "log") { asked.current?.(m.lines); return; }
          if (m.t === "emote") return show(m.seat, m.e);
          joined = true;
          busy = false;
          store.set(LAST_KEY, code);
          if (m.t === "lobby") patch({ phase: "lobby", lobby: m.lobby, view: null, lost: false, error: null });
          if (m.t === "view") patch({ phase: "game", view: m.view, at: Date.now(), lost: false, error: null });
        });
      });
      p.on("error", (e) => {
        if (me !== life.current) return;
        if (!joined) return home(e.type === "peer-unavailable" ? `There is no table with the code ${code}.` : "Could not connect to the host. Some networks block direct connections; try another one.");
        busy = false;
      });
    };
    connect();
    timers.current.push(setInterval(() => {
      if (me !== life.current) return;
      const c = up.current;
      if (joined && !busy && c?.open && Date.now() - seen < GONE) { c.send(pack({ t: "ping" })); return; }
      if (!joined) { if (Date.now() - since > 25000) home("The host does not answer. Some networks block direct connections; try another one."); return; }
      patch({ lost: true });
      if (Date.now() - since > 10000) busy = false;
      connect();
    }, PING));
  }, [close, home, patch, show]);

  // A hot reload runs the cleanup above, which ends the table, but leaves its last picture on the screen.
  useEffect(() => {
    const t = at.current;
    if (!t) return;
    const s = readSave();
    if (t.code) void join(t.code, t.name);
    else if (s) void openHost(t.name, s);
    else home();
  }, [join, openHost, home]);

  /* ------------------------------------------------------------- actions */

  const toHost = useCallback((m: ToHost) => { if (up.current?.open) up.current.send(pack(m)); }, []);
  const mySeat = () => table.current?.seats.findIndex((s) => s.token === token()) ?? -1;
  return {
    state,
    host: useCallback((name: string) => { store.set(SAVE_KEY, null); void openHost(cleanName(name)); }, [openHost]),
    resume: useCallback((name: string) => { const s = readSave(); if (s) void openHost(cleanName(name), s); }, [openHost]),
    join: useCallback((code: string, name: string) => void join(code, cleanName(name)), [join]),
    practice: useCallback((name: string) => practice(cleanName(name)), [practice]),
    leave: useCallback(() => {
      if (training.current) return home();
      if (table.current) for (const c of seatOf.current.keys()) send(c, { t: "ended" });
      else toHost({ t: "bye" });
      store.set(SAVE_KEY, null);
      store.set(LAST_KEY, null);
      // Give the last message a moment to go out.
      const p = peer.current;
      peer.current = null;
      setTimeout(() => p?.destroy(), 400);
      home();
    }, [home, toHost]),
    start: useCallback(() => table.current?.start(randomInts(1)[0]), []),
    /** The next game of a tournament. Everyone moves to their new seat first. */
    next: useCallback(() => {
      const t = table.current, moves = t?.mix();
      if (!t || !moves) return;
      for (const s of seatOf.current.values()) s.seat = moves.indexOf(s.seat);
      t.start(randomInts(1)[0]);
    }, []),
    /** Everyone keeps their seat and returns to the lobby. */
    again: useCallback(() => {
      const t = table.current;
      if (!t) return;
      if (training.current) return practice(t.seats[mySeat()].name);
      const fresh = new Table(t.code, publish);
      fresh.options = t.options;
      fresh.seats = t.seats.map((s) => (s.kind === "human" && s.online ? { ...s, past: undefined } : { name: "", kind: "open", online: false, auto: [...AUTO_DEFAULT] }));
      t.stop();
      table.current = fresh;
      publish();
    }, [practice, publish]),
    seat: useCallback((seat: number) => {
      const t = table.current;
      if (!t) return toHost({ t: "seat", seat });
      const from = mySeat();
      if (t.started || t.seats[seat].kind !== "open") return;
      [t.seats[seat], t.seats[from]] = [t.seats[from], t.seats[seat]];
      publish();
    }, [publish, toHost]),
    options: useCallback((o: Options) => {
      if (!table.current) return;
      table.current.options = o;
      if (!training.current) store.set(OPTIONS_KEY, JSON.stringify(o));
      publish();
    }, [publish]),
    /** `e` is the place in EMOTES. */
    emote: useCallback((e: number) => { if (table.current) tell(mySeat(), e); else toHost({ t: "emote", e }); }, [tell, toHost]),
    answer: useCallback((group: number, a: Omit<Answer, "seat">) => {
      const full = { ...a, seat: -1 };
      if (table.current) table.current.answer(mySeat(), group, full); else toHost({ t: "answer", group, a: full });
    }, [toHost]),
    /** Play an ability card, or reorder classes, outside of a decision of your own. */
    interrupt: useCallback((a: Omit<Answer, "seat">) => {
      const full = { ...a, seat: -1 };
      if (table.current) table.current.interrupt(mySeat(), full); else toHost({ t: "play", a: full });
    }, [toHost]),
    /** The whole log. Null if the host does not answer. */
    story: useCallback(() => new Promise<LogLine[] | null>((done) => {
      if (table.current) return done(table.current.story(mySeat()));
      asked.current = done;
      toHost({ t: "log" });
      setTimeout(() => done(null), 6000);
    }), [toHost]),
    auto: useCallback((cls: string, on: boolean) => { if (table.current) table.current.setAuto(mySeat(), cls, on); else toHost({ t: "auto", cls, on }); }, [toHost]),
  };
}
export type Net = ReturnType<typeof useSession>;
