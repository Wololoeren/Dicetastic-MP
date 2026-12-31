/** Runs one game on the host: clocks, bots, hidden information and saving. Knows nothing about the network. */
import { CLASS_LIMIT, CLASS_LIMITS, HAND_LIMIT, HAND_LIMITS, newGame, play } from "@/game/engine";
import { LENGTHS, newCup, scores, type Cup, type Row, type Score } from "./cup";
import type { AbilityInst, Answer, AskData, Game, Gen, LogLine, Play, Player, Step } from "@/game/types";

export interface Seat { name: string; kind: "open" | "human" | "bot"; token?: string; online: boolean; auto: string[]; /** The finished games of a tournament. */ past?: Score[] }
/** Seconds to respond to an event, and to take a decision of your own; 0 is no limit. More than 1 game is a tournament. `classes` is the class-limit, `hand` the hand-limit (0 is unlimited), `speed` how many times faster the bots play. */
/** `suggest` is 1 when everybody at the table gets the button that suggests dice. */
export interface Options { react: number; think: number; games: number; classes: number; hand: number; speed: number; suggest: number }
export const SPEEDS = [1, 1.5, 2, 3];
export const DEFAULT_OPTIONS: Options = { react: 10, think: 90, games: 1, classes: CLASS_LIMIT, hand: HAND_LIMIT, speed: 1, suggest: 0 };
/** What the host can choose for `react` and `think`. */
export const REACT: [number, string][] = [[5, "5 seconds"], [10, "10 seconds"], [20, "20 seconds"], [0, "No limit"]];
export const THINK: [number, string][] = [[45, "45 seconds"], [90, "90 seconds"], [180, "3 minutes"], [0, "No limit"]];
/** The settings of last time, as far as they can still be chosen. */
export function knownOptions(saved: unknown): Options {
  const may: Record<keyof Options, number[]> = { react: REACT.map(([n]) => n), think: THINK.map(([n]) => n), games: [1, ...LENGTHS], classes: CLASS_LIMITS, hand: HAND_LIMITS, speed: SPEEDS, suggest: [0, 1] };
  const out = { ...DEFAULT_OPTIONS };
  if (saved && typeof saved === "object") for (const k of Object.keys(out) as (keyof Options)[]) { const v = (saved as Partial<Options>)[k]; if (v !== undefined && may[k].includes(v)) out[k] = v; }
  return out;
}
export interface Save { v: number; code: string; seed: number; seats: Seat[]; options: Options; log: [number, Answer][]; cup?: Cup | null }
/** Raise it when a change to the rules would make an old save play out differently. */
export const SAVE_VERSION = 14;

/** Rogue, Fishkin and Shield-Master are Actives nobody normally declines. */
export const AUTO_DEFAULT = ["rogue", "fishkin", "shield-master"];
/** From Futurama, South Park, and Rick and Morty. */
export const BOTS = [
  "Fry", "Leela", "Bender", "Zoidberg", "Professor", "Hermes", "Amy", "Zapp", "Kif", "Nibbler",
  "Cartman", "Kenny", "Stan", "Kyle", "Butters", "Randy", "Towelie", "Chef", "Timmy", "Garrison",
  "Rick", "Morty", "Summer", "Beth", "Jerry", "Birdperson", "Meeseeks", "Squanchy", "Pickle Rick", "Unity",
];
/** The bots of the game before, who take a break. */
let resting: string[] = [];
/** Other bots every time, and never the name of a player at the table. */
function newBots(n: number, players: string[]): string[] {
  const taken = new Set([...players.map((p) => p.toLowerCase()), ...resting.map((b) => b.toLowerCase())]);
  const free = BOTS.filter((b) => !taken.has(b.toLowerCase()));
  resting = Array.from({ length: n }, () => free.splice(Math.floor(Math.random() * free.length), 1)[0]);
  return [...resting];
}

export type PlayerView = Omit<Player, "hand"> & { hand: AbilityInst[] | null; cards: number };
export type GameView = Omit<Game, "rng" | "force" | "players" | "classDeck" | "abilityDeck" | "usedTurn" | "usedRound"> & { players: PlayerView[]; classLeft: number; abilityLeft: number };
export interface View {
  you: number;
  g: GameView;
  ask: AskData | null;
  /** Ability cards of yours that can be played this moment, also while somebody else decides. */
  plays: Play[];
  /** Who is deciding. Empty while others may respond, because naming them would tell what they hold. */
  waiting: number[];
  responding: boolean;
  /** Milliseconds left on the clock when this was sent. */
  left: number | null;
  auto: string[];
  /** The host allows the button that suggests dice. */
  suggest: boolean;
  seats: Pick<Seat, "name" | "kind" | "online">[];
  /** The tournament, with the points of the game that just ended. `next`: who sits where in the next game. */
  cup: { game: number; games: number; rows: Row[]; next: number[] | null } | null;
}

export class Table {
  g: Game | null = null;
  code: string;
  seats: Seat[];
  options: Options;
  cup: Cup | null;
  private seed = 0;
  private log: [number, Answer][] = [];
  private it: Gen | null = null;
  private step: Step | null = null;
  private count = 0;
  private queue: Answer[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];
  private clock: { group: number; ends: number } | null = null;

  constructor(code: string, private changed: () => void, save?: Save) {
    this.code = code;
    this.seats = save?.seats ?? Array.from({ length: 6 }, () => ({ name: "", kind: "open", online: false, auto: [...AUTO_DEFAULT] }));
    this.options = { ...DEFAULT_OPTIONS, ...save?.options };
    this.cup = save?.cup ?? null;
    if (save) {
      this.seats.forEach((s) => (s.online = false));
      this.seed = save.seed;
      this.log = save.log;
    }
  }

  get started() { return !!this.g; }
  get over() { return this.g?.phase === "over"; }
  /** A tournament goes on after this game. */
  get more() { return !!this.cup && this.cup.game < this.cup.games; }
  save(): Save { return { v: SAVE_VERSION, code: this.code, seed: this.seed, seats: this.seats, options: this.options, log: this.log, cup: this.cup }; }

  start(seed: number) {
    // In a tournament this only happens before the first game, so the bots keep their names and points.
    const open = this.seats.filter((s) => s.kind === "open");
    if (open.length) {
      const names = newBots(open.length, this.seats.map((s) => s.name));
      open.forEach((s, i) => Object.assign(s, { kind: "bot", name: names[i], online: true, auto: [...AUTO_DEFAULT] }));
    }
    if (!this.cup && this.options.games > 1) this.cup = newCup(this.options.games);
    this.seed = seed;
    this.log = [];
    this.begin();
    this.next(null);
  }
  /** Writes down the points and makes the teams of the next game. Returns who came from which seat; `start` then begins it. */
  mix(): number[] | null {
    if (!this.over || !this.more) return null;
    const cup = this.cup!, moves = cup.plan[cup.game - 1], got = scores(this.g!);
    const seats = this.seats.map((s, i) => ({ ...s, past: [...(s.past ?? []), got[i]] }));
    this.seats = moves.map((from) => seats[from]);
    cup.game++;
    return moves;
  }
  /** Plays the saved answers again; the same seed and answers give the same game. */
  resume() {
    this.begin();
    const saved = new Map(this.log);
    let r = this.it!.next();
    this.count = 0;
    for (; !r.done; this.count++) {
      const known = saved.get(this.count);
      if (!known && r.value.t === "ask") break;
      r = this.it!.next(known ?? null);
    }
    this.step = r.done ? null : r.value;
    this.wait();
    this.changed();
  }
  private begin() {
    this.g = newGame(this.seed, this.seats.map((s) => s.name), this.options.classes, this.options.hand);
    this.it = play(this.g);
    this.count = -1;
    this.step = null;
    this.queue = [];
  }

  private next(reply: Answer | null) {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    for (;;) {
      if (reply) this.log.push([this.count, reply]);
      const r = this.it!.next(reply);
      this.count++;
      this.step = r.done ? null : r.value;
      if (!this.step || this.step.t === "ask" || this.step.ms > 0) break;
      reply = this.step.safe ? this.queue.shift() ?? null : null;
    }
    this.wait();
    this.changed();
  }
  private later(ms: number, f: () => void) { this.timers.push(setTimeout(f, ms)); }

  private byBot(seat: number) { const s = this.seats[seat]; return s.kind === "bot" || !s.online; }
  private wait() {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    const s = this.step;
    if (!s) { this.clock = null; return; }
    const { speed } = this.options;
    if (s.t === "beat") {
      // On a player's turn everything keeps its normal pace.
      this.later(this.byBot(this.g!.turn) ? s.ms / speed : s.ms, () => this.next(s.safe ? this.queue.shift() ?? null : null));
      return;
    }
    const ask = s.ask;
    if (ask.safe && this.queue.length) { const q = this.queue.shift()!; this.later(0, () => this.next(q)); return; }
    for (const seat of ask.seats) {
      if (ask.auto && this.seats[seat].auto.includes(ask.auto)) { this.later(0, () => this.next({ seat, pick: ["yes"] })); return; }
    }
    const limit = (ask.kind === "window" ? this.options.react : this.options.think) * 1000;
    if (this.clock?.group !== ask.group) this.clock = limit && ask.seats.some((x) => !this.byBot(x)) ? { group: ask.group, ends: Date.now() + limit } : null;
    for (const seat of ask.seats) {
      if (this.byBot(seat)) this.later((ask.kind === "window" ? 500 : 1100) / speed, () => this.next(ask.bot(seat)));
      // Out of time: pass on a response, let the bot take any other decision.
      else if (this.clock) this.later(Math.max(0, this.clock.ends - Date.now()) + 400, () => this.next(ask.kind === "window" ? { seat, pass: true } : ask.bot(seat)));
    }
  }

  answer(seat: number, group: number, a: Answer) {
    const s = this.step;
    if (s?.t !== "ask" || s.ask.group !== group || !s.ask.seats.includes(seat)) return;
    this.next({ ...clean(a), seat });
  }
  /** An ability card, or a new order of classes, while somebody else decides or something is being shown. */
  interrupt(seat: number, a: Answer) {
    const c = { ...clean(a), seat };
    if (!this.step || (!c.play && !c.order)) return;
    if (this.step.t === "ask" && this.step.ask.safe) this.next(c);
    else if (this.queue.length < 6 && !this.queue.some((q) => q.seat === seat)) this.queue.push(c);
  }
  setAuto(seat: number, cls: string, on: boolean) {
    if (!AUTO_DEFAULT.includes(cls)) return;
    const s = this.seats[seat];
    s.auto = s.auto.filter((c) => c !== cls).concat(on ? [cls] : []);
    this.refresh();
  }
  /** Somebody came, went or changed: whoever decides now may be a bot, or no longer. */
  refresh() {
    if (this.g) this.seats.forEach((s, i) => (this.g!.players[i].name = s.name));
    if (this.step?.t === "ask") { this.clock = null; this.wait(); }
    this.changed();
  }
  stop() { this.timers.forEach(clearTimeout); this.timers = []; this.it = null; this.step = null; }

  /** The whole log, as far as this seat may see it. A view only carries the end of it. */
  story(you: number): LogLine[] { return this.g?.log.filter((l) => l.only === undefined || l.only === you) ?? []; }
  private standing(): View["cup"] {
    if (!this.cup) return null;
    const { game, games, plan } = this.cup, got = this.over ? scores(this.g!) : null;
    return { game, games, next: this.over && this.more ? plan[game - 1] : null, rows: this.seats.map((s, seat) => ({ seat, name: s.name, past: [...(s.past ?? []), ...(got ? [got[seat]] : [])] })) };
  }
  view(you: number): View {
    const { players, classDeck, abilityDeck, ...rest } = this.g!;
    const g = { ...rest } as Partial<Game>;
    delete g.rng; delete g.force; delete g.usedTurn; delete g.usedRound;
    const ask = this.step?.t === "ask" ? this.step.ask : null;
    const mine = !!ask?.seats.includes(you);
    const plays = ask?.plays.filter((p) => p.seat === you) ?? [];
    return {
      you,
      g: {
        ...(g as GameView),
        // Until everyone has passed, the reveal of who holds what stays with its owner.
        players: players.map((p) => ({ ...p, hand: p.seat === you ? p.hand : null, cards: p.hand.length })),
        classLeft: classDeck.length, abilityLeft: abilityDeck.length,
        log: this.story(you).slice(-120),
      },
      ask: ask && mine ? { id: ask.id, group: ask.group, seats: [you], kind: ask.kind, title: ask.title, text: ask.text, options: ask.options, min: ask.min, max: ask.max, ordered: ask.ordered, acts: ask.acts.filter((a) => a.seat === undefined || a.seat === you), plays, safe: ask.safe, auto: ask.auto, harm: ask.harm } : null,
      plays,
      waiting: ask && ask.kind !== "window" ? ask.seats : [],
      responding: ask?.kind === "window",
      left: this.clock && ask ? Math.max(0, this.clock.ends - Date.now()) : null,
      auto: this.seats[you].auto,
      suggest: !!this.options.suggest,
      seats: this.seats.map(({ name, kind, online }) => ({ name, kind, online })),
      cup: this.standing(),
    };
  }
}

/** Keeps only well-formed parts of what a client sent. The engine then checks whether it is allowed. */
function clean(a: Answer): Omit<Answer, "seat"> {
  const ints = (x: unknown) => (Array.isArray(x) && x.length <= 60 && x.every((n) => Number.isInteger(n)) ? (x as number[]) : undefined);
  const out: Omit<Answer, "seat"> = {};
  if (!a || typeof a !== "object") return out;
  if (Array.isArray(a.pick) && a.pick.length <= 60 && a.pick.every((s) => typeof s === "string")) out.pick = a.pick;
  if (typeof a.act === "string") out.act = a.act;
  if (ints(a.dice)) out.dice = ints(a.dice);
  if (ints(a.order)) out.order = ints(a.order);
  if (a.play && Number.isInteger(a.play.uid)) out.play = { uid: a.play.uid, ...(Number.isInteger(a.play.as) ? { as: a.play.as } : {}) };
  if (a.pass === true) out.pass = true;
  return out;
}
