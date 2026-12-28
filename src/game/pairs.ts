/** Synergy and counters: how two classes do together or against each other, compared with what each does by itself. */
import { CLASS_LIST } from "./cards";

/** Times it happened, and how many of those games were won. A draw counts as half a win. */
export interface Counts { n: number[]; won: number[] }
export interface Pairs {
  games: number;
  /** The classes, in the order the counts use. */
  ids: string[];
  alone: Counts;
  /** One player has both. */
  same: Counts;
  /** Two players on one team. */
  ally: Counts;
  /** Two enemies; the wins are those of the class which comes first in `ids`. */
  enemy: Counts;
}
export type Relation = "same" | "ally" | "enemy";

const counts = (length: number): Counts => ({ n: Array(length).fill(0), won: Array(length).fill(0) });
export function emptyPairs(): Pairs {
  const ids = CLASS_LIST.map((c) => c.id), pairs = (ids.length * (ids.length - 1)) / 2;
  return { games: 0, ids, alone: counts(ids.length), same: counts(pairs), ally: counts(pairs), enemy: counts(pairs) };
}
/** Where the counts of two different classes are, in any order. */
export function pairAt(p: { ids: string[] }, a: number, b: number): number {
  const i = Math.min(a, b), j = Math.max(a, b);
  return i * p.ids.length - (i * (i + 1)) / 2 + j - i - 1;
}
export function addPairs(a: Pairs, b: Pairs): Pairs {
  const sum = (x: Counts, y: Counts): Counts => ({ n: x.n.map((v, i) => v + y.n[i]), won: x.won.map((v, i) => v + y.won[i]) });
  return { games: a.games + b.games, ids: a.ids, alone: sum(a.alone, b.alone), same: sum(a.same, b.same), ally: sum(a.ally, b.ally), enemy: sum(a.enemy, b.enemy) };
}

export interface Bond {
  a: string;
  b: string;
  /** Percentage points of win chance for the team of `a`, on top of what both classes do by themselves. */
  points: number;
  /** Half the width of the 95% range. */
  margin: number;
  n: number;
}
/** With this many pairs a few look good by luck. Beyond this many margins, luck alone gives less than one pair in the whole list. */
const SURE = 1.8;
export const sure = (b: Bond) => Math.abs(b.points) > SURE * b.margin;

/** Every pair once. For enemies, `a` is the one that does better than expected. */
export function bonds(p: Pairs, how: Relation): Bond[] {
  const own = p.ids.map((_, i) => p.alone.won[i] / p.alone.n[i] - 0.5);
  const out: Bond[] = [];
  for (let i = 0; i < p.ids.length; i++) for (let j = i + 1; j < p.ids.length; j++) {
    const at = pairAt(p, i, j), n = p[how].n[at];
    if (!n) continue;
    const expected = 0.5 + own[i] + (how === "enemy" ? -own[j] : own[j]);
    const points = 100 * (p[how].won[at] / n - expected);
    const swap = how === "enemy" && points < 0;
    out.push({ a: p.ids[swap ? j : i], b: p.ids[swap ? i : j], points: swap ? -points : points, margin: 98 / Math.sqrt(n), n });
  }
  return out.sort((x, y) => y.points - x.points);
}
/** The pairs of one class, seen from that class. */
export const bondsOf = (all: Bond[], id: string, how: Relation): Bond[] => all.filter((x) => x.a === id || x.b === id)
  .map((x) => (x.a === id ? x : { ...x, a: id, b: x.a, points: how === "enemy" ? -x.points : x.points }))
  .sort((x, y) => y.points - x.points);

/** The bonds as the bots use them: tenths of points per pair, in the order of `pairAt`. For enemies, for the class which comes first. */
export interface Fits { ids: string[]; same: number[]; ally: number[]; enemy: number[] }
/** Pulls every pair towards zero as far as it is probably luck, so that the bots do not chase noise. */
export function fitsFrom(p: Pairs): Fits {
  const at = Object.fromEntries(p.ids.map((id, i) => [id, i]));
  const table = (how: Relation) => {
    const all = bonds(p, how), luck = (b: Bond) => (b.margin / 1.96) ** 2;
    const real = Math.max(0, all.reduce((n, b) => n + b.points ** 2 - luck(b), 0) / all.length);
    const out: number[] = Array(p.same.n.length).fill(0);
    for (const b of all) {
      const i = at[b.a], j = at[b.b];
      out[pairAt(p, i, j)] = Math.round((10 * b.points * real) / (real + luck(b))) * (how === "enemy" && i > j ? -1 : 1);
    }
    return out;
  };
  return { ids: p.ids, same: table("same"), ally: table("ally"), enemy: table("enemy") };
}
