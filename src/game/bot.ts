/** What a bot would do. It only ever looks at what its own seat may know. */
import { active, alive, classLimit, dieDamage, freeIdx, isMatch, mainTarget, minSetAside, scoreBonus, standIn, validAct } from "./engine";
import measuredFits from "./fits.json";
import { pairAt, type Fits } from "./pairs";
import measured from "./stats.json";
import { worthsFrom, type Stats, type Worths } from "./stats";
import type { Act, Answer, ClassInst, Game, Play } from "./types";

/** Measured by simulated games: src/game/stats.json, made with `npm run stats`. */
const MEASURED: Worths = worthsFrom(measured as unknown as Stats);
let by = MEASURED;
/** Lets simulations try other values. Without an argument, back to the measured ones. */
export const goBy = (w: Worths = MEASURED) => { by = w; };
/** A card without statistics yet counts as average. */
export const worth = (id: string) => by.classes[id] ?? 5.7;
export const cardWorth = (id: string) => by.abilities[id] ?? 5.3;
/** Measured by `npm run stats -- --pairs`. */
const FITS: Fits = measuredFits;
const AT: Record<string, number> = Object.fromEntries(FITS.ids.map((id, i) => [id, i]));
const instWorth = (c: ClassInst) => worth(c.id) + c.perm;
/** How well this class fits a player, in points of win chance: with their own classes, their allies' and against those of the enemy. */
export function fitPoints(g: Game, id: string, seat: number, without?: number): number {
  const x = AT[id];
  let n = 0;
  if (x === undefined) return 0;
  for (const p of g.players) {
    if (!alive(p)) continue;
    const how = p.seat === seat ? "same" : p.team === g.players[seat].team ? "ally" : "enemy";
    for (const c of p.classes) {
      const y = AT[c.id];
      if (y !== undefined && y !== x && c.uid !== without) n += FITS[how][pairAt(FITS, x, y)] * (how === "enemy" && x > y ? -1 : 1);
    }
  }
  return n / 10;
}
/** The same on the scale of worth. Both 0.25 and 0.48 per point won more games than leaving it out. */
export const fit = (g: Game, id: string, seat: number, without?: number) => 0.35 * fitPoints(g, id, seat, without);
/** The best class first, for the player who has it, or for the player who would get it. */
export function byWorth(cs: ClassInst[], g: Game, to?: number) {
  const value = new Map(cs.map((c) => [c, instWorth(c) + fit(g, c.id, to ?? c.owner)]));
  return [...cs].sort((a, b) => value.get(b)! - value.get(a)!);
}
export const pileWorth = (cls: string, ability: string) => (by.startClasses[cls] ?? 0) + (by.startAbilities[ability] ?? 0);

const foes = (g: Game, seat: number) => g.players.filter((p) => alive(p) && p.team !== g.players[seat].team);
/** The enemy closest to dying, among the offered seats. Null if they offer no enemy: better nobody than an ally. */
export function weakest(g: Game, seat: number, seats: number[]): number | null {
  const f = foes(g, seat).filter((p) => seats.includes(p.seat)).sort((a, b) => a.hp - b.hp);
  return f[0]?.seat ?? null;
}

/* ---- the attack roll: exact best play by dynamic programming ---- */

/** Every sorted throw of n dice with its probability. */
const THROWS: { top: number[]; p: number }[][] = [[]];
{
  const fact = [1, 1, 2, 6, 24, 120, 720];
  for (let n = 1; n <= 6; n++) {
    const out: { top: number[]; p: number }[] = [];
    const go = (v: number, left: number, dice: number[], ways: number) => {
      if (v === 0) { if (!left) out.push({ top: dice, p: (ways * fact[n]) / 6 ** n }); return; }
      for (let k = 0; k <= left; k++) go(v - 1, left - k, [...dice, ...Array(k).fill(v)], ways / fact[k]);
    };
    go(6, n, [], 1);
    THROWS.push(out);
  }
}
const CHOOSE = [[1], [1, 1], [1, 2, 1], [1, 3, 3, 1], [1, 4, 6, 4, 1], [1, 5, 10, 10, 5, 1], [1, 6, 15, 20, 15, 6, 1]];
/**
 * What a damage roll is still worth when n dice are thrown, and how many dice it still sets aside, with the best choice of dice in every
 * throw. A die which matches counts as 1; `second` is what a second face that matches is worth next to it, if there is one.
 */
const PLANS = new Map<number, { v: number[]; n: number[] }>();
function plan(second = 0) {
  const r = Math.round(second * 1000) / 1000;
  const known = PLANS.get(r);
  if (known) return known;
  const v = Array(7).fill(0), n = Array(7).fill(0);
  for (let round = 0; round < 60; round++) {
    for (let dice = 1; dice <= 6; dice++) {
      let value = 0, count = 0;
      for (let i = 0; i <= dice; i++) for (let j = 0; j <= (r ? dice - i : 0); j++) {
        if (!(i + j)) continue;
        const p = CHOOSE[dice][i] * CHOOSE[dice - i][j] * (1 / 6) ** (i + j) * (r ? 4 / 6 : 5 / 6) ** (dice - i - j);
        let best = -Infinity, taken = 0;
        for (let k = 1; k <= i + j; k++) {
          const x = Math.min(k, i) + r * Math.max(0, k - i) + v[dice - k];
          if (x >= best) { best = x; taken = k; }
        }
        value += p * best;
        count += p * (taken + n[dice - taken]);
      }
      v[dice] = value;
      n[dice] = count;
    }
    v[0] = v[6]; n[0] = n[6]; // Rollover
  }
  PLANS.set(r, { v, n });
  return { v, n };
}

/** Everything below is counted in health: one point is one damage dealt, or one damage less taken. */
const CARD = 4;
const own = (g: Game, seat: number, id: string) => g.players[seat].classes.filter((c) => c.id === id && active(g, c)).length;
const team = (g: Game, seat: number, id: string) => g.players.filter((p) => p.team === g.players[seat].team).reduce((n, p) => n + own(g, p.seat, id), 0);
const anywhere = (g: Game, id: string) => g.players.reduce((n, p) => n + own(g, p.seat, id), 0);
/** What +1 to the next attack-score is worth. */
const NEXT = 1.7;
/** What an ability card is worth to this player. */
const cardFor = (g: Game, seat: number) => CARD * (own(g, seat, "halfling") ? 1.7 : 1);

/** How the classes in play turn one set-aside die of a damage roll into damage. */
function hitting(g: Game, seat: number) {
  const target = mainTarget(g, seat);
  let times = (1 + own(g, seat, "mage") / 2) * (4 / 3) ** team(g, seat, "barbarian");
  if (target !== null && g.players[target].hp > 15) times *= 2 ** own(g, seat, "pirate");
  const others = foes(g, seat).filter((p) => p.seat !== target);
  if (own(g, seat, "dragon")) times *= 1 + others.length / 4;
  if (own(g, seat, "monster")) times *= 1 + others.filter((p) => p.classes.some((c) => c.shared)).length;
  const one = team(g, seat, "druid") ? 2 : 1, monk = own(g, seat, "monk") > 0;
  /** What the face of the target number adds, and a second face that counts, if there is one: Monk's 1, or Goblin's 6 flipped to a 1. */
  const main = (tn: number) => (tn === 1 ? one : tn), second = (tn: number) => ((tn > 1 ? monk : team(g, seat, "goblin")) ? one : 0);
  const human = team(g, seat, "human"), next = NEXT * own(g, seat, "wizard");
  const gives = (damage: number, dice = 1) => times * (damage + human * dice) + next * dice;
  /** The best way to go on with a damage roll with this target number, in points, by the number of dice thrown. */
  const later = (tn: number) => {
    const die = gives(main(tn)), p = plan(second(tn) ? gives(second(tn)) / die : 0);
    return { points: (n: number) => p.v[n] * die, dice: p.n };
  };
  return { times, gives, later, human, next, rogue: 3 * team(g, seat, "rogue"), q: (tn: number) => (second(tn) ? 2 : 1) / 6 };
}

/** What an attack-score is worth to this player, with the classes in play. `key` is all it depends on. */
function scoreWorth(g: Game, seat: number): { key: string; at: (score: number) => number } {
  const me = g.players[seat], card = cardFor(g, seat);
  const hit = hitting(g, seat), imps = anywhere(g, "imp"), enemies = foes(g, seat);
  const pool = enemies.reduce((n, p) => n + p.hp, 0);
  const mates = g.players.filter((p) => p.team === me.team && p !== me);
  const bard = own(g, seat, "bard") * CARD * (1 + mates.filter(alive).length), monk = own(g, seat, "monk") * card;
  const druid = team(g, seat, "druid") > 0, vampire = own(g, seat, "vampire"), wounds = me.max - me.hp;
  const revive = own(g, seat, "cleric") && mates.some((p) => !alive(p)) ? 10 : 0;
  const medusa = own(g, seat, "medusa") ? enemies.reduce((n, p) => n + Math.min(p.hp, 5 * p.classes.length) + 2 * p.classes.length, 0) : 0;
  const hurt = 0.9 - 0.3 * own(g, seat, "devil"), hunter = own(g, seat, "demon-hunter");
  const necromancers = CARD * (team(g, seat, "necromancer") - own(g, seat, "necromancer"));
  const dying = mates.some(alive) ? 12 : 40;
  const key = [me.hp, wounds, pool, card, hit.times, hit.human, hit.rogue, hit.next, hit.q(1), hit.q(2), imps, bard, monk, druid, vampire, revive, medusa, hurt, hunter, necromancers, dying].join();
  const at = (score: number) => {
    let v = score >= 29 && score <= 31 ? bard : 0;
    if (score < 30) {
      const n = 30 - score + imps;
      return v - n * hurt - (n >= me.hp ? dying : 0) + hunter * Math.min(n, pool) + necromancers;
    }
    if (score === 30) return v + card;
    if (score === 31) v += monk;
    if (score >= 37 && medusa) return v + medusa;
    const tn = score - 30, roll = hit.later(tn), dice = roll.dice[6];
    const damage = roll.points(6) - dice * hit.next + hit.times * hit.rogue * (1 - (1 - hit.q(tn)) ** 6);
    if (vampire) v += Math.min(wounds, damage / 3) * 0.9;
    if (revive && damage > 5) v += revive;
    return v + Math.min(damage, 1.5 * pool) + dice * hit.next;
  };
  return { key, at };
}

/** By how much Elf lowers this attack-score: only for a score that is worth more, like 31 for Bard. */
export function scoreCut(g: Game, seat: number, score: number): number {
  const v = scoreWorth(g, seat).at;
  return [0, 1, 2].sort((a, b) => v(score - b) - v(score - a))[0];
}
/** Values of positions already worked out, by everything they depend on: one attack roll asks for the same ones several times. */
const KNOWN = new Map<string, Float64Array>();
/** The best way to go on with an attack roll. */
function attackPlan(g: Game, seat: number) {
  const bonus = scoreBonus(g, seat).reduce((n, b) => n + b.n, 0);
  const least = [0, 1, 2, 3, 4, 5, 6].map((n) => minSetAside(g, seat, n));
  const witch = own(g, seat, "witch"), shaman = team(g, seat, "shaman") * 2 - anywhere(g, "shaman");
  const pain = witch * (1 + anywhere(g, "imp")) * 0.9;
  /** What setting aside a face adds to the attack-score, and what else it brings. */
  const add = [0, 1, 2, 3, 4, 5, 6];
  const side = [0, 0, 0, 0, 0, 2 * NEXT * witch - pain, 0];
  /** What Shaman makes of the first 1 or 2 that is set aside. After that it did its work for this turn: `spent`. */
  const first = shaman * CARD, already = !!g.roll?.dice.some((d) => d.held && d.v <= 2);
  const rank = (v: number) => 1.9 * add[v] + side[v];
  /** Best dice first. One low die moves up when Shaman pays for it. */
  const sorted = <T>(items: T[], face: (x: T) => number, spent = already): T[] => {
    const out = [...items].sort((a, b) => rank(face(b)) - rank(face(a)));
    const low = first > 0 && !spent ? out.findIndex((x) => face(x) <= 2) : -1;
    if (low > 0) {
      const [x] = out.splice(low, 1), worth = rank(face(x)) + first, at = out.findIndex((y) => rank(face(y)) < worth);
      out.splice(at < 0 ? out.length : at, 0, x);
    }
    return out;
  };
  const byRank = (dice: number[], spent = already) => sorted(dice, (v) => v, spent);
  const plain = [2, 3, 4, 5, 6].every((v) => rank(v) >= rank(v - 1));
  const worthOf = scoreWorth(g, seat);
  const key = [worthOf.key, bonus, least, side, first].join();
  let memo = KNOWN.get(key)!;
  if (!memo) {
    if (KNOWN.size > 500) KNOWN.clear();
    KNOWN.set(key, (memo = new Float64Array(2 * 6 * 50).fill(NaN)));
  }
  /** The best number of these dice to set aside, best dice first, and what that is worth. */
  const choose = (dice: number[], sum: number): { k: number; v: number } => {
    const n = dice.length;
    let k = n, v = -Infinity, s = sum, extra = 0, spent = already;
    for (let i = 1; i <= n; i++) {
      s += add[dice[i - 1]];
      extra += side[dice[i - 1]];
      if (!spent && dice[i - 1] <= 2) { spent = true; extra += first; }
      if (i < least[n]) continue;
      const x = extra + thrown(n - i, s, spent);
      if (x > v) { v = x; k = i; }
    }
    return { k, v };
  };
  const thrown = (n: number, sum: number, before: boolean): number => {
    const at = (before ? 300 : 0) + n * 50 + sum;
    if (!Number.isNaN(memo[at])) return memo[at];
    if (!n) return (memo[at] = worthOf.at(Math.max(0, sum + bonus)));
    let v = 0;
    for (const { top, p } of THROWS[n]) {
      // The same as choose(), without making anything: this runs millions of times.
      const dice = plain && (before || first <= 0) ? top : byRank(top, before);
      let best = -Infinity, s = sum, extra = 0, spent = before;
      for (let i = 1; i <= n; i++) {
        s += add[dice[i - 1]];
        extra += side[dice[i - 1]];
        if (!spent && dice[i - 1] <= 2) { spent = true; extra += first; }
        if (i < least[n]) continue;
        const x = extra + thrown(n - i, s, spent);
        if (x > best) best = x;
      }
      v += p * best;
    }
    memo[at] = v;
    return v;
  };
  return { sorted, byRank, choose };
}
/** What this player does with the attack roll on the table. `reroll` is what a reroll of up to 3 dice gains, and which dice. */
export function attackDice(g: Game, seat: number, mayReroll = false): { dice: number[]; reroll: { gain: number; dice: number[] } } {
  const roll = g.roll!;
  const { sorted, byRank, choose } = attackPlan(g, seat);
  const free = sorted(freeIdx(roll), (i) => roll.dice[i].v);
  const faces = free.map((i) => roll.dice[i].v);
  const now = choose(faces, roll.sum);
  const reroll = { gain: -Infinity, dice: [] as number[] };
  if (mayReroll) {
    for (let m = 1; m <= Math.min(3, free.length); m++) {
      const keep = faces.slice(0, -m);
      const v = THROWS[m].reduce((t, { top, p }) => t + p * choose(byRank([...keep, ...top]), roll.sum).v, 0) - now.v;
      if (v > reroll.gain) Object.assign(reroll, { gain: v, dice: free.slice(-m) });
    }
  }
  return { dice: free.slice(0, now.k), reroll };
}
/** What rerolling all free dice brings the player who rolls. */
function rerollAll(g: Game): number {
  const roll = g.roll!, seat = roll.seat, faces = freeIdx(roll).map((i) => roll.dice[i].v);
  if (roll.kind === "attack") {
    const { byRank, choose } = attackPlan(g, seat);
    return THROWS[faces.length].reduce((t, { top, p }) => t + p * choose(byRank(top), roll.sum).v, 0) - choose(byRank(faces), roll.sum).v;
  }
  const worths = rollWorth(g);
  return worths.later(faces.length) - worths.after(faces.filter((v) => isMatch(g, roll, v)), faces.length);
}
/** What Warlock's 2 self-inflicted damage costs this player. */
export function warlockCost(g: Game, seat: number): number {
  const n = 2 + anywhere(g, "imp");
  if (n >= g.players[seat].hp) return 99;
  return n * (g.players[seat].hp <= 6 ? 2 : 0.9) - n * own(g, seat, "demon-hunter") - CARD * (team(g, seat, "necromancer") - own(g, seat, "necromancer"));
}

/* ---- the damage roll ---- */

/** What the dice of the damage roll on the table are worth. `aside`: dice are already set aside in this throw, so it may go on without more. */
function rollWorth(g: Game, aside = false) {
  const roll = g.roll!, { gives, later: from } = hitting(g, roll.seat), later = from(roll.tn).points;
  const die = (v: number) => gives(dieDamage(g, roll, v));
  /** How many of these matching faces to set aside out of n free dice, best first, and what that and the rest of the roll are worth. */
  const keep = (faces: number[], n: number, least = 1) => {
    let best = least ? { v: 0, k: 0 } : { v: later(n), k: 0 }, sum = 0;
    [...faces].sort((a, b) => die(b) - die(a)).forEach((f, i) => {
      sum += die(f);
      const v = sum + later(n - i - 1);
      if (v >= best.v) best = { v, k: i + 1 };
    });
    return best;
  };
  const after = (faces: number[], n: number) => keep(faces, n, aside ? 0 : 1).v;
  const free = freeIdx(roll), loose = free.filter((i) => !isMatch(g, roll, roll.dice[i].v));
  const matching = free.filter((i) => !loose.includes(i)).sort((a, b) => die(roll.dice[b].v) - die(roll.dice[a].v));
  const hits = matching.map((i) => roll.dice[i].v);
  return { gives, later, keep, after, free, loose, matching, hits, now: after(hits, free.length) };
}
/** What rerolling loose dice adds to a damage roll, on average. */
function damageReroll(g: Game, aside: boolean): { gain: number; dice: number[] } {
  const { after, free, loose, hits, now } = rollWorth(g, aside);
  const m = Math.min(3, loose.length);
  const v = THROWS[m].reduce((s, { top, p }) => s + p * after([...hits, ...top.filter((f) => isMatch(g, g.roll!, f))], free.length), 0);
  return { gain: v - now, dice: loose.slice(0, m) };
}
/** The free die of a damage roll that gains most when it is flipped, if any does. */
export function bestFlip(g: Game): { gain: number; die?: number } {
  const roll = g.roll!, { free, after, now } = rollWorth(g);
  let best: { gain: number; die?: number } = { gain: 0 };
  for (const i of free) {
    const faces = free.map((d) => (d === i ? 7 - roll.dice[d].v : roll.dice[d].v)).filter((v) => isMatch(g, roll, v));
    const gain = after(faces, free.length) - now;
    if (gain > best.gain + 1e-9) best = { gain, die: i };
  }
  return best;
}
const subsets = (idx: number[]) => Array.from({ length: 2 ** idx.length }, (_, m) => idx.filter((_, i) => m & (1 << i))).sort((a, b) => a.length - b.length);
export function damageAct(g: Game, seat: number, acts: Act[], aside = false): { act: string; dice: number[] } {
  const roll = g.roll!;
  const has = (id: string) => acts.some((a) => a.id === id);
  const { free, loose, matching, hits, after, keep, gives, now } = rollWorth(g, aside);
  const v = (i: number) => roll.dice[i].v;
  if (has("goblin") && isMatch(g, roll, 1)) {
    const six = loose.filter((i) => v(i) === 6);
    const flipped = (n: number) => after([...hits, ...Array(n).fill(1)], free.length);
    const n = six.map((_, i) => i + 1).reduce((a, b) => (flipped(b) >= flipped(a) ? b : a), 0);
    if (n) return { act: "goblin", dice: six.slice(0, n) };
  }
  if (has("cook")) {
    const flip = bestFlip(g);
    if (flip.die !== undefined) return { act: "cook", dice: [flip.die] };
  }
  // At least one die that matches, and all of them unless the roll is worth more with some thrown again.
  const { k } = keep(hits, free.length, aside ? 0 : 1);
  const go = { act: k || !hits.length ? "go" : "on", dice: k < hits.length ? matching.slice(0, k) : [] };
  let best = go, top = now;
  // Dice already set aside in this throw keep the roll going, just like a match does.
  const consider = (act: string, dice: number[], points: number) => {
    const x = gives(points, dice.length) + keep(matching.filter((i) => !dice.includes(i)).map(v), free.length - dice.length, 0).v;
    if (x > top) { top = x; best = { act, dice }; }
  };
  if (has("ranger")) for (const s of subsets(free)) if (validAct(g, "ranger", s)) consider("ranger", s, [0, 0, 0, 6, 10, 15, 21][s.length]);
  if (has("medusa")) for (const s of subsets(loose)) if (validAct(g, "medusa", s)) consider("medusa", s, roll.tn);
  if (best !== go) return best;
  if (has("beast") && loose.length && gives(roll.tn) + keep(hits, free.length - 1, 0).v - top > CARD) return { act: "beast", dice: [loose[0]] };
  if (has("warlock") && loose.length) {
    const r = damageReroll(g, aside);
    if (r.gain > warlockCost(g, seat)) return { act: "warlock", dice: r.dice };
  }
  return best;
}

/* ---- choosing players and classes ---- */

/** What healing this player by n is worth: more when close to dying, and overhealing makes Angel stronger. */
function healWorth(g: Game, by: number, to: number, n: number): number {
  const p = g.players[to];
  const got = Math.min(n, p.max - p.hp);
  const cleric = g.players.some((q) => q.team === p.team && q !== p && q.classes.some((c) => c.id === "cleric" && active(g, c) && !g.usedTurn.includes(`c${c.uid}`)));
  return (got * (p.hp <= 12 ? 1.6 : 1) + (n > got ? 6 * own(g, to, "angel") : 0) + (cleric ? CARD : 0)) * (p.team === g.players[by].team ? 1 : -1);
}
export const healTarget = (g: Game, seat: number, seats: number[], n: number) => [...seats].sort((a, b) => healWorth(g, seat, b, n) - healWorth(g, seat, a, n))[0];
const strength = (g: Game, seat: number) => g.players[seat].classes.reduce((n, c) => n + (c.shared ? 0 : instWorth(c)), 0);
/** Whom to revive: the dead ally with the best classes, or else a living Angel, who heals 10. */
export function reviveTarget(g: Game, seat: number, seats: number[]): number | null {
  const mine = seats.filter((s) => g.players[s].team === g.players[seat].team);
  return mine.filter((s) => !alive(g.players[s])).sort((a, b) => strength(g, b) - strength(g, a))[0] ?? mine[0] ?? null;
}
/** Whom to steal a card from: the enemy with the most. */
export const richest = (g: Game, seat: number, seats: number[]) => seats.filter((s) => g.players[s].team !== g.players[seat].team).sort((a, b) => g.players[b].hand.length - g.players[a].hand.length)[0] ?? null;
/** What it brings to hide this player: every enemy who aims at them turns to the next one, who had better be healthier. */
function hiding(g: Game, seat: number): number {
  const next = standIn(g, seat);
  return next === null ? 0 : (g.players[next].hp - g.players[seat].hp) * foes(g, seat).filter((p) => mainTarget(g, p.seat) === seat).length;
}
export const stealthTarget = (g: Game, seats: number[]) => [...seats].sort((a, b) => hiding(g, b) - hiding(g, a))[0];
/** Classes which work again for everybody who shares them, and those which hurt or do nothing when shared. */
const SHARED: Record<string, number> = {
  fishkin: 4, shaman: 3, tinker: 4, rogue: 3, human: 3, sergeant: 3, general: 3, mentor: 2, zombie: 3, barbarian: 2,
  emo: -9, monster: -3, goblin: -4, werewolf: -4, joker: -2, orc: -2, "beast-master": -1, enchanter: -9,
};
export const byShared = (cs: ClassInst[]) => [...cs].sort((a, b) => worth(b.id) + (SHARED[b.id] ?? 0) - worth(a.id) - (SHARED[a.id] ?? 0));
/** An enemy Monster hits everybody who shares a class. */
export const sharingHurts = (g: Game, seat: number) => foes(g, seat).some((p) => own(g, p.seat, "monster"));
/** Which class Werewolf replaces: anything below what a new class is worth on average. Itself only when it has nothing left to improve. */
export function replaceable(g: Game, seat: number): ClassInst | undefined {
  const mine = g.players[seat].classes.filter((c) => !c.shared);
  const bad = byWorth(mine.filter((c) => c.id !== "werewolf"), g).at(-1);
  if (bad && instWorth(bad) + fit(g, bad.id, seat) < 5.7) return bad;
  return mine.find((c) => c.id === "werewolf");
}
const cards = (g: Game, seat: number) => g.players[seat].classes.filter((c) => !c.shared).length;
/** Merge gives the team as many new classes as the ally has. With equal numbers, the classes of a hurt ally are safer elsewhere. */
export const mergeTarget = (g: Game, seats: number[]) => [...seats].sort((a, b) => cards(g, b) - cards(g, a) || g.players[a].hp - g.players[b].hp)[0];

/* ---- ability cards ---- */

/** The ability card this bot wants to play right now, if any. */
export function botPlay(g: Game, seat: number, plays: Play[]): Answer | null {
  // With every class in play, Level up can draw the next Level up forever.
  if (g.usedTurn.filter((x) => x === `play${seat}`).length >= 30) return null;
  const me = g.players[seat];
  const m = g.moment;
  const mine = (s: number) => g.players[s].team === me.team;
  const allies = g.players.filter((p) => mine(p.seat) && p !== me && alive(p));
  const roll = g.roll;
  const free = m.k === "free" && g.turn === seat;
  /** The damage roll already beats every enemy. More would only spill over to its own team. */
  const wins = () => {
    const hit = hitting(g, roll!.seat);
    return Math.max(0, roll!.sum + roll!.perDie * roll!.count) * roll!.times * Math.min(hit.times, 2) >= foes(g, seat).reduce((n, p) => n + p.hp, 0);
  };
  const wants = (id: string): boolean => {
    switch (id) {
      case "shield": return !!g.hit && mine(g.hit.to) && (g.hit.amount >= 5 || g.hit.amount >= g.players[g.hit.to].hp);
      case "heal": return g.players.some((p) => mine(p.seat) && alive(p) && healWorth(g, seat, p.seat, 5) >= 5);
      case "bless": return mine(roll!.seat) && roll!.count >= 2 && !wins();
      case "curse": return !mine(roll!.seat) && roll!.count >= 2;
      case "critical-hit": return mine(roll!.seat) && roll!.sum >= 6 && !wins();
      case "dagger": return mine(roll!.seat) && roll!.score! >= 27;
      case "luck": return m.k === "throw" && (mine(roll!.seat) ? 1 : -1) * rerollAll(g) > 3;
      case "assist": return m.k === "throw" && m.kind === "damage" && bestFlip(g).gain >= 8;
      case "supercharged": return roll!.tn <= 3;
      case "steal": return true;
      case "backstab": return true;
      case "stealth": return free && [me, ...allies].some((p) => p.hp <= 15 && hiding(g, p.seat) >= 6);
      case "revive": return free && g.players.some((p) => mine(p.seat) && (!alive(p) || (own(g, p.seat, "angel") > 0 && p.max - p.hp >= 10)));
      case "dual-class": return free && [me, ...allies].some((p) => p.classes.length < 2);
      case "triple-class": case "level-up": case "trio": case "treasure-map": return free;
      case "scope": return free && foes(g, seat).length > 0;
      case "demote": return free && foes(g, seat).some((p) => p.classes.some((c) => !c.shared && instWorth(c) >= 6));
      case "mind-games": {
        const take = byWorth(foes(g, seat).flatMap((p) => p.classes.filter((c) => !c.shared)), g)[0];
        const give = byWorth(me.classes.filter((c) => !c.shared), g).at(-1);
        return free && !!take && !!give && instWorth(take) + fit(g, take.id, seat, give.uid) > instWorth(give) + fit(g, give.id, seat);
      }
      case "merge": return free && allies.some((p) => cards(g, p.seat) >= 2 && cards(g, seat) + cards(g, p.seat) <= classLimit(g, seat));
      case "generosity": return free && allies.length > 0;
      case "symbiosis": return free && !sharingHurts(g, seat);
      default: return false;
    }
  };
  const play = plays.filter((p) => p.seat === seat && p.as.includes(seat) && wants(p.id)).sort((a, b) => cardWorth(b.id) - cardWorth(a.id))[0];
  return play ? { seat, play: { uid: play.uid } } : null;
}
