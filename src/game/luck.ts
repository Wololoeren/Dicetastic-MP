/**
 * How lucky the dice were, apart from how well they were used.
 *
 * Every throw is compared with what the same dice give on average. An attack roll is worth the attack-score it leads to when the
 * right dice are set aside, a damage roll the number of dice that show the target number, later throws and rollovers included.
 * So a throw that beats the average is lucky, whatever the player then does with it, and the average of every throw is 0.
 */
export interface Luck {
  /** Attack-score above or below average, in all attack rolls together. */
  attack: number;
  attacks: number;
  /** Dice with the target number above or below average, in all damage rolls together. */
  damage: number;
  /** Damage rolls in which one side of a die counts, and in which two do (Monk). */
  damages: [number, number];
}
export const noLuck = (): Luck => ({ attack: 0, attacks: 0, damage: 0, damages: [0, 0] });

/** Every throw of n dice, sorted from high to low, with its chance. */
function throwsOf(n: number, max = 6): { v: number[]; p: number }[] {
  const fact = (x: number): number => (x < 2 ? 1 : x * fact(x - 1));
  const out: { v: number[]; p: number }[] = [];
  const add = (v: number[], top: number) => {
    if (v.length === n) {
      let ways = fact(n);
      for (let s = 1; s <= 6; s++) ways /= fact(v.filter((x) => x === s).length);
      out.push({ v, p: ways / 6 ** n });
    } else for (let s = top; s >= 1; s--) add([...v, s], s);
  };
  add([], max);
  return out;
}

/* The average attack-score of n free dice, and the chance of every score. Filled from few dice to many. */
const SCORE = [0];
const SCORES: number[][] = [[1]];
/** The best way to set aside at least `min` of these dice: how many, and the attack-score that gives on average. */
function best(v: number[], min: number) {
  const s = [...v].sort((a, b) => b - a);
  let sum = 0, k = 0, worth = -1;
  s.forEach((x, i) => {
    sum += x;
    if (i + 1 >= min && sum + SCORE[s.length - i - 1] > worth) { k = i + 1; worth = sum + SCORE[s.length - k]; }
  });
  return { k, worth };
}
for (let n = 1; n <= 6; n++) {
  const all = throwsOf(n).map((t) => ({ ...t, ...best(t.v, 1) }));
  SCORE[n] = all.reduce((x, t) => x + t.p * t.worth, 0);
  SCORES[n] = Array(6 * n + 1).fill(0);
  for (const t of all) {
    const sum = t.v.slice(0, t.k).reduce((a, b) => a + b, 0);
    SCORES[n - t.k].forEach((p, i) => (SCORES[n][i + sum] += t.p * p));
  }
}
const averages = new Map<number, number>();
function average(n: number, min: number): number {
  if (min <= 1) return SCORE[n];
  const key = n * 10 + min;
  if (!averages.has(key)) averages.set(key, throwsOf(n).reduce((x, t) => x + t.p * best(t.v, min).worth, 0));
  return averages.get(key)!;
}

/* The same for damage rolls, with 1 or 2 sides that count. */
const chance = (n: number, h: number, p: number) => {
  let c = 1;
  for (let i = 0; i < h; i++) c = (c * (n - i)) / (i + 1);
  return c * p ** h * (1 - p) ** (n - h);
};
/** Dice still to come on average, by number of free dice; 0 free dice is a rollover. */
const HITS = [1, 2].map((sides) => {
  const e = Array(7).fill(0) as number[];
  for (let pass = 0; pass < 200; pass++) {
    for (let n = 1; n <= 6; n++) {
      e[n] = 0;
      for (let h = 1; h <= n; h++) e[n] += chance(n, h, sides / 6) * (h + e[n - h]);
    }
    e[0] = e[6];
  }
  return e;
});
const MOST = 90;
const HITCOUNTS = [1, 2].map((sides) => {
  // at[n][c]: the chance to be about to throw n dice with c already set aside.
  const at = Array.from({ length: 7 }, () => Array(MOST + 1).fill(0) as number[]);
  const end = Array(MOST + 1).fill(0) as number[];
  at[6][0] = 1;
  for (let c = 0; c <= MOST; c++) for (let n = 6; n >= 1; n--) for (let h = 0; h <= n; h++) {
    const p = at[n][c] * chance(n, h, sides / 6);
    if (!h || c + h >= MOST) end[Math.min(MOST, c + h)] += p;
    else at[n - h || 6][c + h] += p;
  }
  return end;
});
const worth = (sides: number, n: number, h: number) => (h ? h + HITS[sides - 1][n - h] : 0);

/** An attack roll: `now` are the free dice after the throw, of which the first `fresh` were thrown. */
export function attackLuck(now: number[], fresh: number, min: number): number {
  const got = best(now, min).worth;
  if (fresh === now.length) return got - average(fresh, min);
  const rest = now.slice(fresh);
  return got - throwsOf(fresh).reduce((x, t) => x + t.p * best([...t.v, ...rest], min).worth, 0);
}
/** A damage roll: `now` says of the free dice whether they count, of which the first `fresh` were thrown. */
export function damageLuck(now: boolean[], fresh: number, sides: number): number {
  const count = (a: boolean[]) => a.filter(Boolean).length;
  const rest = count(now.slice(fresh));
  let mean = 0;
  for (let h = 0; h <= fresh; h++) mean += chance(fresh, h, sides / 6) * worth(sides, now.length, rest + h);
  return worth(sides, now.length, count(now)) - mean;
}

/* ------------------------------------------------------------- the estimate */

const plus = (a: number[], b: number[]) => {
  const out = Array(a.length + b.length - 1).fill(0) as number[];
  a.forEach((x, i) => { if (x > 1e-12) b.forEach((y, j) => (out[i + j] += x * y)); });
  return out;
};
const mean = (a: number[]) => a.reduce((n, p, i) => n + p * i, 0);
/** The share of all players with these rolls who had less luck; the same luck counts for half. */
function share(luck: number, rolls: number[][]): number {
  const all = rolls.reduce(plus, [1]);
  const x = luck + mean(all);
  const below = (k: number) => all.reduce((n, p, i) => n + (i < k ? p : i === k ? p / 2 : 0), 0);
  const k = Math.floor(x + 1e-6);
  return below(k) + (below(k + 1) - below(k)) * Math.max(0, x - k);
}
/** The normal distribution, and back. */
function normal(z: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const tail = 0.3989422804 * Math.exp((-z * z) / 2) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return z > 0 ? 1 - tail : tail;
}
function inverse(p: number): number {
  let low = -5, high = 5;
  for (let i = 0; i < 40; i++) { const m = (low + high) / 2; if (normal(m) < p) low = m; else high = m; }
  return (low + high) / 2;
}

/** From 0 (nobody had less luck) to 1, with 0.5 as average. Null without such a roll. Total counts attack and damage equally. */
export function estimate(l: Luck): { attack: number | null; damage: number | null; total: number | null } {
  const times = (n: number, a: number[]) => Array.from({ length: n }, () => a);
  const attack = l.attacks ? share(l.attack, times(l.attacks, SCORES[6])) : null;
  const damage = l.damages[0] + l.damages[1] ? share(l.damage, [...times(l.damages[0], HITCOUNTS[0]), ...times(l.damages[1], HITCOUNTS[1])]) : null;
  return { attack, damage, total: attack === null ? damage : damage === null ? attack : normal((inverse(attack) + inverse(damage)) / Math.SQRT2) };
}
/** 1% to 99%: nobody is certain to be the luckiest there is. */
export const percent = (x: number | null) => (x === null ? "–" : `${Math.min(99, Math.max(1, Math.round(x * 100)))}%`);
