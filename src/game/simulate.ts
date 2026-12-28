/** Plays whole games between bots and counts how the cards do. Runs in a web worker and in scripts/stats.mjs. */
import { goBy } from "./bot";
import { newClass, newGame, play } from "./engine";
import { emptyPairs, pairAt, type Counts, type Pairs } from "./pairs";
import { emptyStats, type Stats, type Worths } from "./stats";
import type { Game } from "./types";

const NAMES = ["1", "2", "3", "4", "5", "6"];

/**
 * One game between bots. Starting cards are dealt at random instead of drafted. Good cards are drafted by whoever may choose
 * first, so a drafted card's win rate would say as much about the seat as about the card. `dealt` runs right after the deal.
 */
function playOne(seed: number, dealt?: (g: Game) => void): { g: Game; won: (seat: number) => number } {
  const g = newGame(seed, NAMES);
  g.track = [];
  // Its own chance, so that the deal does not depend on the shuffle.
  let rng = Math.imul(seed + 1, 0x9e3779b1);
  const it = play(g);
  let r = it.next(), steps = 0;
  while (!r.done) {
    if (++steps > 100000) throw new Error(`Game ${seed} never ends. Round ${g.round}: ${r.value.t === "ask" ? r.value.ask.title : ""} ${g.log.slice(-12).map((l) => l.text).join(" ")}`);
    const step = r.value;
    if (dealt && g.phase === "play") { dealt(g); dealt = undefined; }
    if (step.t === "beat") r = it.next(null);
    else if (g.phase === "draft") {
      rng = (Math.imul(rng ^ (rng >>> 15), 0x2c1b3c6d) + 0x6d2b79f5) | 0;
      const { options, seats } = step.ask;
      r = it.next({ seat: seats[0], pick: [options[((rng ^ (rng >>> 13)) >>> 0) % options.length].id] });
    } else r = it.next(step.ask.bot(step.ask.seats[0]));
  }
  return { g, won: (seat) => (g.winner === "draw" ? 0.5 : g.winner === g.players[seat].team ? 1 : 0) };
}

/** Counts how every card does. */
export function simulate(seed: number, games: number, worths?: Worths): Stats {
  goBy(worths);
  const s = emptyStats();
  for (let i = 0; i < games; i++) {
    const { g, won } = playOne(seed + i);
    s.games++;
    s.rounds += g.round;
    if (g.winner === "draw") s.draws++;
    s.starter += won(g.starter);
    for (const p of g.piles) {
      if (p.taken === null) continue;
      for (const c of [s.classes[p.cls], s.abilities[p.ability.id]]) { c.start[0]++; c.start[1] += won(p.taken); }
    }
    for (const { seat, id, how } of g.track!) {
      const c = s.classes[id] ?? s.abilities[id];
      if (how === "played") c.played++;
      else { c.drawn[0]++; c.drawn[1] += won(seat); }
    }
  }
  goBy();
  return s;
}

/**
 * Counts how pairs of classes do: on one player, on allies and on enemies. Everybody gets a second class from the deck, so
 * that one game says something about 6, 24 and 36 of them.
 */
export function simulatePairs(seed: number, games: number, worths?: Worths): Pairs {
  goBy(worths);
  const s = emptyPairs();
  const at = Object.fromEntries(s.ids.map((id, i) => [id, i]));
  const add = (t: Counts, i: number, won: number) => { t.n[i]++; t.won[i] += won; };
  for (let k = 0; k < games; k++) {
    let had: number[][] = [];
    const { won } = playOne(seed + k, (g) => {
      for (const p of g.players) p.classes.push({ ...newClass(g, g.classDeck.shift()!, p.seat), pending: true });
      had = g.players.map((p) => p.classes.map((c) => at[c.id]));
    });
    s.games++;
    had.forEach((mine, a) => {
      mine.forEach((x) => add(s.alone, x, won(a)));
      add(s.same, pairAt(s, mine[0], mine[1]), won(a));
      for (let b = a + 1; b < had.length; b++) for (const x of mine) for (const y of had[b]) {
        if ((b - a) % 2 === 0) add(s.ally, pairAt(s, x, y), won(a));
        // Counted for whoever has the class that comes first in the list.
        else add(s.enemy, pairAt(s, x, y), won(x < y ? a : b));
      }
    });
  }
  goBy();
  return s;
}

/** Real, drafted games between bots which go by `a` and bots which go by `b`, both sides played equally. Returns the score of `a`. */
export function duel(seed: number, games: number, a: Worths, b: Worths): number {
  let score = 0;
  for (let i = 0; i < games; i++) {
    const g = newGame(seed + (i >> 1), NAMES);
    const by = (seat: number) => goBy((g.players[seat].team + i) % 2 ? b : a);
    const it = play(g);
    by(g.turn);
    let r = it.next();
    while (!r.done) {
      const step = r.value;
      let answer = null;
      if (step.t === "ask") { by(step.ask.seats[0]); answer = step.ask.bot(step.ask.seats[0]); }
      by(g.turn);
      r = it.next(answer);
    }
    score += g.winner === "draw" ? 0.5 : (g.winner! + i) % 2 ? 0 : 1;
  }
  goBy();
  return score / games;
}
