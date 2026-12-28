/** What simulations count, and what the numbers mean. No rules in here: src/game/simulate.ts plays the games. */
import { ABILITY_LIST, CLASS_LIST } from "./cards";

/** How often it happened, and how many of those games that player's team won. A draw counts as half a win. */
export type Tally = [n: number, won: number];
export interface CardStats {
  /** A player began the game with it. */
  start: Tally;
  /** A player drew it unseen from the deck later on. */
  drawn: Tally;
  /** Times it was played. Always 0 for classes. */
  played: number;
}
export interface Stats {
  games: number;
  draws: number;
  rounds: number;
  /** Wins of the starting player's team, a draw as half. */
  starter: number;
  classes: Record<string, CardStats>;
  abilities: Record<string, CardStats>;
}

const none = (): CardStats => ({ start: [0, 0], drawn: [0, 0], played: 0 });
/** Every card in the game has a row, so new cards show up by themselves. */
export const emptyStats = (): Stats => ({
  games: 0, draws: 0, rounds: 0, starter: 0,
  classes: Object.fromEntries(CLASS_LIST.map((c) => [c.id, none()])),
  abilities: Object.fromEntries(ABILITY_LIST.map((c) => [c.id, none()])),
});
export function addStats(a: Stats, b: Stats): Stats {
  const sum = (x: Tally, y: Tally): Tally => [x[0] + y[0], x[1] + y[1]];
  const cards = (x: Record<string, CardStats>, y: Record<string, CardStats>) =>
    Object.fromEntries([...new Set([...Object.keys(x), ...Object.keys(y)])].map((id) => {
      const p = x[id] ?? none(), q = y[id] ?? none();
      return [id, { start: sum(p.start, q.start), drawn: sum(p.drawn, q.drawn), played: p.played + q.played }];
    }));
  return {
    games: a.games + b.games, draws: a.draws + b.draws, rounds: a.rounds + b.rounds, starter: a.starter + b.starter,
    classes: cards(a.classes, b.classes), abilities: cards(a.abilities, b.abilities),
  };
}

export type Kind = "classes" | "abilities";
export type Way = "start" | "drawn";
export interface Effect {
  /** Percentage points of win chance above or below the average card gotten in the same way. */
  points: number;
  /** Half the width of the 95% range. */
  margin: number;
  n: number;
}
/** What each card does to the win chance. Cards which never came up are left out. */
export function effects(s: Stats, kind: Kind, way: Way): Record<string, Effect> {
  const rows = Object.entries(s[kind]).filter(([, c]) => c[way][0] > 0);
  const [n, won] = rows.reduce((t, [, c]) => [t[0] + c[way][0], t[1] + c[way][1]], [0, 0]);
  const mean = won / n;
  return Object.fromEntries(rows.map(([id, c]) => {
    const [k, w] = c[way];
    return [id, { points: 100 * (w / k - mean), margin: 196 * Math.sqrt((mean * (1 - mean)) / k), n: k }];
  }));
}

/** What the bots go by. */
export interface Worths {
  /** 0 to 10, for a card gained during the game. */
  classes: Record<string, number>;
  abilities: Record<string, number>;
  /** Win chance in percentage points, for the draft. This includes the health of a class. */
  startClasses: Record<string, number>;
  startAbilities: Record<string, number>;
}
export function worthsFrom(s: Stats): Worths {
  // The bot's rules of thumb ("demote a class of 6 or more", "a permanent +1 is worth 1") expect this average and spread.
  const scale = (kind: Kind, mid: number, spread: number) => {
    const rows = Object.entries(effects(s, kind, "drawn"));
    const mean = rows.reduce((t, [, e]) => t + e.points, 0) / rows.length;
    const sd = Math.sqrt(rows.reduce((t, [, e]) => t + (e.points - mean) ** 2, 0) / rows.length) || 1;
    return Object.fromEntries(rows.map(([id, e]) => [id, Math.max(0, Math.min(10, mid + (spread * (e.points - mean)) / sd))]));
  };
  const points = (kind: Kind) => Object.fromEntries(Object.entries(effects(s, kind, "start")).map(([id, e]) => [id, e.points]));
  return { classes: scale("classes", 5.7, 1.4), abilities: scale("abilities", 5.3, 1.6), startClasses: points("classes"), startAbilities: points("abilities") };
}
