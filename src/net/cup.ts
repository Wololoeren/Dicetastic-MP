/** A tournament: several games at one table with new teams every time, and points for everybody who wins. */
import type { Game } from "@/game/types";

export const LENGTHS = [3, 5, 7];

/** What one player got out of one game. Damage only counts to break a tie. */
export interface Score { points: number; dealt: number }
/** `plan` says for every game after the first who moves where: seat i goes to whoever sat on seat plan[game - 1][i] before. */
export interface Cup { game: number; games: number; plan: number[][] }

/** Everybody on the winning team gets the health their whole team has left. A draw gives nothing. */
export function scores(g: Pick<Game, "winner" | "players" | "tally">): Score[] {
  const health = g.players.filter((p) => p.team === g.winner).reduce((n, p) => n + p.hp, 0);
  return g.players.map((p) => ({ points: p.team === g.winner ? health : 0, dealt: g.tally[p.seat].dealt }));
}

/** The 10 ways to make two teams of 3, by the two players who join player 0. */
const SPLITS = [1, 2, 3, 4].flatMap((a) => [2, 3, 4, 5].filter((b) => b > a).map((b) => [0, a, b]));
const together = (team: number[], a: number, b: number) => team.includes(a) === team.includes(b);
/** How unevenly players were on a team with each other: the most often of any two players, then the least often. */
function uneven(teams: number[][]) {
  let most = 0, least = 99;
  for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) {
    const n = teams.filter((t) => together(t, a, b)).length;
    most = Math.max(most, n);
    least = Math.min(least, n);
  }
  return most * 10 - least;
}
function shuffled<T>(a: T[], random: () => number): T[] {
  const out = [...a];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [out[i], out[j]] = [out[j], out[i]]; }
  return out;
}

/** The first game is played as everybody sat down. No teams come back, and everybody plays with everybody as evenly as possible. */
export function newCup(games: number, random: () => number = Math.random): Cup {
  const first = [0, 2, 4];
  const rest = shuffled(SPLITS.filter((s) => s.join() !== first.join()), random);
  let best: number[][] = [], score = Infinity;
  const choose = (from: number, chosen: number[][]) => {
    if (chosen.length === games - 1) {
      const n = uneven([first, ...chosen]);
      if (n < score) { score = n; best = chosen; }
      return;
    }
    for (let i = from; i < rest.length; i++) choose(i + 1, [...chosen, rest[i]]);
  };
  choose(0, []);
  let before = [0, 1, 2, 3, 4, 5];
  const plan = shuffled(best, random).map((team) => {
    const sides = shuffled([team, before.filter((p) => !team.includes(p))], random).map((t) => shuffled(t, random));
    const now = before.map((_, seat) => sides[seat % 2][seat >> 1]);
    const moves = now.map((p) => before.indexOf(p));
    before = now;
    return moves;
  });
  return { game: 1, games, plan };
}

export interface Row { seat: number; name: string; past: Score[] }
export interface Ranked extends Row { place: number; total: number; wins: number; dealt: number }
/** Most points first. Equal points: more games won, then more damage dealt. Only then do players share a place. */
export function ranking(rows: Row[]): Ranked[] {
  const all = rows.map((r) => ({
    ...r, place: 1, total: r.past.reduce((n, x) => n + x.points, 0), wins: r.past.filter((x) => x.points > 0).length, dealt: r.past.reduce((n, x) => n + x.dealt, 0),
  }));
  const compare = (a: Ranked, b: Ranked) => b.total - a.total || b.wins - a.wins || b.dealt - a.dealt;
  all.sort((a, b) => compare(a, b) || a.seat - b.seat);
  all.forEach((r, i) => { r.place = i && !compare(all[i - 1], r) ? all[i - 1].place : i + 1; });
  return all;
}
