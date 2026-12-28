/** What a bot would do. It only ever looks at what its own seat may know. */
import { CLASSES } from "./cards";
import { alive, freeIdx, isMatch, mainTarget, minSetAside, scoreBonus, validAct } from "./engine";
import type { Act, Answer, ClassInst, Game, Play } from "./types";

/** Rough worth of a class, 0 to 10. */
const WORTH: Record<string, number> = {
  mage: 7, rogue: 7, barbarian: 7, paladin: 6, "death-knight": 6, vampire: 6, shaman: 5, thief: 4, bard: 4, demon: 6, priest: 8, monk: 6,
  "beast-master": 6, cleric: 6, warlock: 6, druid: 6, warrior: 7, "demon-hunter": 5, hunter: 6, mystic: 1, psychic: 6, ghost: 7, zombie: 7, orc: 6,
  human: 6, gnome: 2, tinker: 6, fishkin: 7, ooze: 5, enchanter: 5, mentor: 5, necromancer: 4, evoker: 5, dwarf: 6, werewolf: 4, goblin: 4, elf: 5,
  dragon: 6, berserker: 6, halfling: 4, angel: 5, devil: 7, emo: 6, medusa: 8, imp: 6, monster: 4, ranger: 6, "shield-master": 4, pirate: 8,
  wizard: 7, witch: 6, joker: 6, general: 7, sergeant: 7, cook: 7,
};
const CARD_WORTH: Record<string, number> = {
  "triple-class": 9, "dual-class": 8, "level-up": 7, critical: 6, "critical-hit": 7, revive: 7, merge: 3, dagger: 6, bless: 6, trio: 6, shield: 6,
  "treasure-map": 5, backstab: 6, heal: 5, steal: 5, curse: 5, demote: 5, "mind-games": 5, symbiosis: 5, supercharged: 4, luck: 4, assist: 4, scope: 3, stealth: 4, generosity: 2,
};
export const worth = (id: string) => WORTH[id] ?? 5;
export const cardWorth = (id: string) => CARD_WORTH[id] ?? 4;
const instWorth = (c: ClassInst) => worth(c.id) + c.perm;
export const byWorth = (cs: ClassInst[]) => [...cs].sort((a, b) => instWorth(b) - instWorth(a));
export const pileWorth = (cls: string, ability: string) => worth(cls) + CLASSES[cls].hp / 6 + cardWorth(ability) / 3;

const foes = (g: Game, seat: number) => g.players.filter((p) => alive(p) && p.team !== g.players[seat].team);
/** The enemy closest to dying, among the offered seats if there is a choice. */
export function weakest(g: Game, seat: number, seats?: number[]): number {
  const f = foes(g, seat).filter((p) => !seats || seats.includes(p.seat)).sort((a, b) => a.hp - b.hp);
  return f[0]?.seat ?? seats?.[0] ?? seat;
}
export function neediest(g: Game, seat: number, seats: number[]): number {
  const mine = seats.map((s) => g.players[s]).filter((p) => p.team === g.players[seat].team);
  return (mine.sort((a, b) => (a.max - a.hp > 0 ? a.hp : 99) - (b.max - b.hp > 0 ? b.hp : 99))[0] ?? g.players[seats[0]]).seat;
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
const worthOf = (score: number, hp: number) => {
  if (score > 30) return 1.9 * (score - 30) + 0.8;
  if (score === 30) return 1.5;
  return -(30 - score) * 0.9 - (30 - score >= hp ? 12 : 0);
};
export function attackDice(g: Game, seat: number): number[] {
  const roll = g.roll!;
  const bonus = scoreBonus(g, seat).reduce((n, b) => n + b.n, 0);
  const hp = g.players[seat].hp;
  const memo = new Map<number, number>();
  const best = (n: number, sum: number): number => {
    if (!n) return worthOf(sum + bonus, hp);
    const key = n * 100 + sum;
    const known = memo.get(key);
    if (known !== undefined) return known;
    const min = minSetAside(g, seat, n);
    let ev = 0;
    for (const { top, p } of THROWS[n]) {
      let max = -Infinity, s = sum;
      for (let k = 1; k <= n; k++) {
        s += top[k - 1];
        if (k >= min) max = Math.max(max, best(n - k, s));
      }
      ev += p * max;
    }
    memo.set(key, ev);
    return ev;
  };
  const free = freeIdx(roll).sort((a, b) => roll.dice[b].v - roll.dice[a].v);
  let pick = free, top = -Infinity, s = roll.sum;
  for (let k = 1; k <= free.length; k++) {
    s += roll.dice[free[k - 1]].v;
    const v = k >= minSetAside(g, seat, free.length) ? best(free.length - k, s) : -Infinity;
    if (v > top) { top = v; pick = free.slice(0, k); }
  }
  return pick;
}

/* ---- the damage roll ---- */

const subsets = (idx: number[]) => Array.from({ length: 2 ** idx.length }, (_, m) => idx.filter((_, i) => m & (1 << i))).sort((a, b) => a.length - b.length);
export function damageAct(g: Game, seat: number, acts: Act[]): { act: string; dice: number[] } {
  const roll = g.roll!;
  const has = (id: string) => acts.some((a) => a.id === id);
  const free = freeIdx(roll);
  const loose = free.filter((i) => !isMatch(g, roll, roll.dice[i].v));
  const v = (i: number) => roll.dice[i].v;
  if (has("goblin")) {
    const six = loose.filter((i) => v(i) === 6);
    if (six.length && isMatch(g, roll, 1)) return { act: "goblin", dice: six };
  }
  if (has("cook")) {
    const i = loose.find((d) => isMatch(g, roll, 7 - v(d)));
    if (i !== undefined) return { act: "cook", dice: [i] };
  }
  if (has("ranger")) {
    const run = subsets(free).reverse().find((s) => validAct(roll, "ranger", s));
    if (run && [0, 0, 0, 6, 10, 15, 21][run.length] > run.filter((i) => !loose.includes(i)).length * roll.tn) return { act: "ranger", dice: run };
  }
  if (has("medusa")) {
    const sum = subsets(loose).find((s) => validAct(roll, "medusa", s));
    if (sum) return { act: "medusa", dice: sum };
  }
  const hits = free.length - loose.length;
  if (has("beast") && loose.length && (loose.length === 1 || g.players[seat].hand.length > 2 || roll.tn >= 5)) return { act: "beast", dice: [loose[0]] };
  if (has("warlock") && !hits && loose.length >= 2 && g.players[seat].hp > 8 && roll.tn >= 3) return { act: "warlock", dice: loose.slice(0, 3) };
  return { act: "go", dice: [] };
}

/* ---- ability cards ---- */

/** The ability card this bot wants to play right now, if any. */
export function botPlay(g: Game, seat: number, plays: Play[]): Answer | null {
  const me = g.players[seat];
  const m = g.moment;
  const mine = (s: number) => g.players[s].team === me.team;
  const allies = g.players.filter((p) => mine(p.seat) && p !== me && alive(p));
  const roll = g.roll;
  const own = m.k === "free" && g.turn === seat;
  const wants = (id: string): boolean => {
    switch (id) {
      case "shield": return !!g.hit && mine(g.hit.to) && (g.hit.amount >= 5 || g.hit.amount >= g.players[g.hit.to].hp);
      case "heal": return g.players.some((p) => mine(p.seat) && alive(p) && p.max - p.hp >= 5);
      case "bless": return mine(roll!.seat) && roll!.count >= 2;
      case "curse": return !mine(roll!.seat) && roll!.count >= 2;
      case "critical-hit": return mine(roll!.seat) && roll!.sum >= 5;
      case "dagger": return mine(roll!.seat) && roll!.score! >= 27 && roll!.score! <= 34;
      case "luck": return m.k === "throw" && m.kind === "damage" && mine(roll!.seat) && freeIdx(roll!).every((i) => !isMatch(g, roll!, roll!.dice[i].v)) && freeIdx(roll!).length >= 2;
      case "assist": return m.k === "throw" && m.kind === "damage" && freeIdx(roll!).some((i) => !isMatch(g, roll!, roll!.dice[i].v) && isMatch(g, roll!, 7 - roll!.dice[i].v));
      case "supercharged": return roll!.tn <= 3;
      case "steal": case "backstab": return true;
      case "stealth": return own && me.hp <= 14;
      case "revive": return own && g.players.some((p) => mine(p.seat) && !alive(p));
      case "dual-class": return own && [me, ...allies].some((p) => p.classes.length < 2);
      case "triple-class": case "level-up": case "trio": case "treasure-map": return own;
      case "scope": return own && weakest(g, seat) !== mainTarget(g, seat);
      case "demote": return own && foes(g, seat).some((p) => p.classes.some((c) => !c.shared && instWorth(c) >= 6));
      case "mind-games": {
        const take = byWorth(foes(g, seat).flatMap((p) => p.classes.filter((c) => !c.shared)))[0];
        const give = byWorth(me.classes.filter((c) => !c.shared)).at(-1);
        return own && !!take && !!give && instWorth(take) > instWorth(give);
      }
      case "merge": return own && allies.some((p) => p.classes.length >= 3);
      case "generosity": return own && me.classes.filter((c) => !c.shared).length >= 2 && allies.some((p) => p.classes.length < me.classes.length);
      case "symbiosis": return own;
      default: return false;
    }
  };
  const play = plays.filter((p) => p.seat === seat && p.as.includes(seat) && wants(p.id)).sort((a, b) => cardWorth(b.id) - cardWorth(a.id))[0];
  return play ? { seat, play: { uid: play.uid } } : null;
}
