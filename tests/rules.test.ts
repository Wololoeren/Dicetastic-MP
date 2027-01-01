import { describe, expect, test } from "vitest";
import { botPlay } from "@/game/bot";
import { draftOrder, foresee, foreseeRoll, internals as I, mainTarget, minSetAside, newGame, play, playable, scoreBonus, sergeantMatters } from "@/game/engine";
import { attackLuck, damageLuck, estimate, noLuck } from "@/game/luck";
import { usesOf } from "@/lib/story";
import type { Answer, Ask, Game, Gen } from "@/game/types";
import { NAMES } from "./sim";

/** Seats 0, 2, 4 against 1, 3, 5; everyone 30 health. `classes` maps a seat to its classes, `hands` to its ability cards. */
function table(classes: Record<number, string[]> = {}, hands: Record<number, string[]> = {}): Game {
  const g = newGame(1, NAMES);
  g.phase = "play"; g.round = 1; g.classesOn = true;
  for (const p of g.players) {
    p.hp = p.max = 30;
    p.classes = (classes[p.seat] ?? []).map((id) => {
      g.classDeck = g.classDeck.filter((c) => c !== id);
      return { uid: ++g.uid, id, owner: p.seat, inactive: false, perm: 0, permHeal: 0, bank: 0, fives: 0 };
    });
    p.hand = (hands[p.seat] ?? []).map((id) => g.abilityDeck.splice(g.abilityDeck.findIndex((c) => c.id === id), 1)[0]);
  }
  return g;
}
type Script = (ask: Ask, g: Game) => Partial<Answer> | null | undefined;
/** Runs one piece of the rules. Without a scripted answer everybody passes, says no or picks the first option. */
function go(g: Game, gen: Gen<unknown>, script: Script = () => null): string[] {
  const seen: string[] = [];
  let r = gen.next();
  for (let i = 0; !r.done; i++) {
    if (i > 5000) throw new Error("endless");
    if (r.value.t === "beat") { r = gen.next(null); continue; }
    const a = r.value.ask, seat = a.seats[0];
    seen.push(a.title);
    const say = script(a, g);
    const idle: Partial<Answer> = a.kind === "window" ? { pass: true } : a.kind === "pick" ? { pick: a.options.some((o) => o.id === "no") ? ["no"] : a.options.slice(0, a.min).map((o) => o.id) }
      : { act: a.acts[0].id, dice: g.roll?.dice.flatMap((d, k) => (d.held ? [] : [k])).slice(0, a.acts[0].id === "set" ? 6 : 0) };
    r = gen.next({ seat, ...(say ?? idle) } as Answer);
  }
  return seen;
}
const hp = (g: Game) => g.players.map((p) => p.hp);
const dice = (g: Game, ...d: number[]) => { g.force = d; };
const borrow = (g: Game, s: number, id: string) => g.players[s].classes.push({ uid: ++g.uid, id, owner: s, inactive: false, perm: 0, permHeal: 0, bank: 0, fives: 0, shared: { of: g.uid, until: "card", by: s } });
const top = (g: Game) => g.log.map((l) => l.text).join("\n");
const playIt = (id: string): Script => (a) => { const p = a.plays.find((x) => x.id === id); return p ? { seat: p.seat, play: { uid: p.uid } } : null; };

describe("attack and damage roll", () => {
  test("below 30: self-inflicted damage equal to 30 − attack-score", () => {
    const g = table(); dice(g, 5, 5, 5, 4, 3, 3); go(g, I.attack(g, 0));
    expect(hp(g)[0]).toBe(25);
  });
  test("exactly 30 draws 1 ability card", () => {
    const g = table(); dice(g, 5, 5, 5, 5, 5, 5); go(g, I.attack(g, 0));
    expect(g.players[0].hand).toHaveLength(1); expect(hp(g)).toEqual([30, 30, 30, 30, 30, 30]);
  });
  test("above 30: matching dice count their target number, until none appears", () => {
    const g = table(); dice(g, 6, 6, 6, 6, 5, 4, /* 33 */ 3, 3, 1, 1, 2, 4, 3, 5, 5, 6, 1, 1, 2); go(g, I.attack(g, 0));
    expect(hp(g)[1]).toBe(30 - 9);
  });
  test("Overcharge: 6's count as the target number", () => {
    const g = table(); dice(g, 6, 1, 1, 2, 2, 3, 1, 1, 2, 2, 3); go(g, I.damage(g, 0, 8));
    expect(hp(g)[1]).toBe(22);
  });
  test("Rollover: six fresh dice on the same total, and Elf grows", () => {
    const g = table({ 3: ["elf"] }); dice(g, 1, 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3); go(g, I.damage(g, 0, 1));
    expect(hp(g)[1]).toBe(23); expect(g.players[3].classes[0].perm).toBe(2);
  });
  test("the extra die rules of Sergeant and Joker", () => {
    const g = table({ 1: ["joker"], 3: ["sergeant"] });
    expect([6, 5, 4, 3, 2, 1].map((n) => minSetAside(g, 0, n))).toEqual([2, 1, 1, 2, 2, 1]);
    expect(minSetAside(g, 4, 3)).toBe(1); // Ed attacks Flo, not the Joker
  });
});

describe("bots", () => {
  test("an endless row of Level up ends: a bot plays at most 30 cards in one turn", () => {
    const g = table({ 0: ["general"] }, { 0: ["level-up"] });
    g.moment = { k: "free" }; g.classDeck = []; g.abilityDeck = g.abilityDeck.filter((c) => c.id === "level-up").slice(0, 3);
    let n = 0;
    for (;;) {
      const a = botPlay(g, 0, playable(g, 0, true));
      if (!a) break;
      go(g, I.playCard(g, a, true)); n++;
    }
    expect(n).toBe(30); expect(g.players[0].hand.length).toBe(1);
  });
});

describe("targets and spillover", () => {
  test("next living enemy clockwise; a main target is taken up again when revived", () => {
    const g = table(); expect(mainTarget(g, 0)).toBe(1);
    g.players[0].target = 3; g.players[3].hp = 0; expect(mainTarget(g, 0)).toBe(5);
    g.players[3].hp = 1; expect(mainTarget(g, 0)).toBe(3);
  });
  test("spillover has no attacker: Rogue only counts once, Demon doubles it", () => {
    const g = table({ 0: ["rogue"], 2: ["demon"] }); g.players[1].hp = 5;
    go(g, I.deal(g, 0, 1, 7, ""), (a) => (a.auto === "rogue" ? { pick: ["yes"] } : null));
    expect(hp(g)[1]).toBe(0); expect(hp(g)[3]).toBe(20);
  });
  test("without enemies left it hits yourself or the next ally clockwise", () => {
    const g = table(); g.players[1].hp = 2; g.players[3].hp = g.players[5].hp = 0;
    go(g, I.deal(g, 0, 1, 6, "")); expect(hp(g)[2]).toBe(26);
  });
});

describe("classes", () => {
  test("Mage, Barbarian and Pirate add extra-damage, Shield-Master cuts it", () => {
    let g = table({ 0: ["mage"] }); go(g, I.deal(g, 0, 1, 9, "")); expect(hp(g)[1]).toBe(17);
    g = table({ 2: ["barbarian"] }); go(g, I.deal(g, 0, 1, 9, "")); expect(hp(g)[1]).toBe(18);
    g = table({ 0: ["pirate"] }); go(g, I.deal(g, 0, 1, 5, "")); expect(hp(g)[1]).toBe(20);
    g = table({ 0: ["pirate"], 1: ["shield-master"] }); go(g, I.deal(g, 0, 1, 5, "")); expect(hp(g)[1]).toBe(22);
  });
  test("Ghost ignores less than 6; General draws when damage is reduced", () => {
    const g = table({ 1: ["ghost"], 4: ["general"] }); go(g, I.deal(g, 0, 1, 5, "")); expect(hp(g)[1]).toBe(30); expect(g.players[4].hand).toHaveLength(1);
    go(g, I.deal(g, 0, 1, 6, "")); expect(hp(g)[1]).toBe(24);
  });
  test("Zombie passes on the whole hit, once per turn", () => {
    const g = table({ 1: ["zombie"] }); g.players[1].hp = 4; go(g, I.deal(g, 0, 1, 10, "")); expect(hp(g).slice(0, 4)).toEqual([30, 4, 30, 20]);
    go(g, I.deal(g, 0, 1, 10, "")); expect(hp(g)[1]).toBe(0); expect(hp(g)[3]).toBe(14);
  });
  test("Orc discards itself against lethal damage", () => {
    const g = table({ 1: ["orc"] }); g.players[1].hp = 9; go(g, I.deal(g, 0, 1, 20, "")); expect(hp(g)[1]).toBe(4); expect(g.classDiscard[0]).toBe("orc");
  });
  test("Imp adds 1 to self-inflicted damage, Necromancer draws for an ally", () => {
    const g = table({ 0: ["imp"], 2: ["necromancer"] }); go(g, I.selfDamage(g, 0, 3, "x"));
    expect(hp(g)[0]).toBe(26); expect(g.players[0].classes[0].perm).toBe(1); expect(g.players[2].hand).toHaveLength(1);
  });
  test("attack-score bonuses add up", () => {
    const g = table({ 0: ["devil", "berserker"], 1: ["emo"], 2: ["general"] }); g.players[0].hp = 19; g.players[5].hp = 0;
    expect(scoreBonus(g, 0).reduce((n, b) => n + b.n, 0)).toBe(2 + 2 - 1 + 1);
  });
  test("Medusa sets aside dice which add up, Ranger a staircase", () => {
    let g = table({ 0: ["medusa"] }); dice(g, 1, 3, 5, 5, 6, 6, 1, 1, 1, 1);
    go(g, I.damage(g, 0, 4), (a, x) => (a.acts.some((c) => c.id === "medusa") && x.roll!.dice[1].v === 3 && !x.roll!.dice[1].held ? { act: "medusa", dice: [0, 1] } : null));
    expect(hp(g)[1]).toBe(26);
    g = table({ 0: ["ranger"] }); dice(g, 1, 2, 3, 4, 6, 6, 1, 1);
    go(g, I.damage(g, 0, 5), (a, x) => (a.acts.some((c) => c.id === "ranger") && x.roll!.throws === 1 ? { act: "ranger", dice: [0, 1, 2, 3] } : null));
    expect(hp(g)[1]).toBe(20);
  });
  test("Medusa at 37 or more deactivates all enemy classes and ends the turn", () => {
    const g = table({ 0: ["medusa", "devil"], 1: ["ghost", "rogue"], 3: ["tinker"] }); g.players[0].max = 40; g.players[0].hp = 30; dice(g, 6, 6, 6, 6, 6, 6);
    go(g, I.attack(g, 0)); expect(hp(g)).toEqual([30, 20, 30, 25, 30, 30]); expect(g.players[1].classes.every((c) => c.inactive)).toBe(true);
    g.turn = 1; go(g, I.turnStart(g, 1), (a) => ({ pick: [a.options[1].id] })); expect(g.players[1].classes.map((c) => c.inactive)).toEqual([true, false]);
  });
  test("a damage roll: set aside only some of the dice that match, but at least one, and only dice that match", () => {
    const g = table(); dice(g, 5, 5, 5, 2, 2, 2, /* two 5's thrown again */ 1, 5, 2, 2, 2, /* the last 4 */ 3, 3, 3, 3);
    const asked: string[] = [], tries = [[3], [0, 3], [1]]; let n = 0;
    go(g, I.damage(g, 0, 5), (a) => { if (a.title !== "Damage roll") return null; asked.push(a.acts[0].label); return { act: "go", dice: tries[n++] ?? [] }; });
    expect(asked).toEqual(["Set aside all 3", "Set aside all 3", "Set aside all 3"]); expect(hp(g)[1]).toBe(30 - 10);
  });
  test("Monk also matches 1's, which add 1 and not the target number; Druid counts them 2 times", () => {
    let g = table({ 0: ["monk"] }); dice(g, 1, 5, 1, 2, 3, 3, 2, 2, 3); go(g, I.damage(g, 0, 5)); expect(hp(g)[1]).toBe(30 - 7);
    g = table({ 0: ["monk"], 2: ["druid"] }); dice(g, 1, 4, 2, 2, 3, 3, 2, 2, 3, 3); go(g, I.damage(g, 0, 4)); expect(hp(g)[1]).toBe(30 - 6);
    g = table({ 0: ["monk"] }); dice(g, 1, 6, 2, 2, 3, 3, 2, 2, 3, 3); go(g, I.damage(g, 0, 9)); expect(hp(g)[1]).toBe(30 - 10);
  });
  test("Joker swaps with the attacker; Death knight strikes back", () => {
    let g = table({ 0: ["rogue"], 1: ["joker"] }); go(g, I.deal(g, 0, 1, 4, "")); expect(g.players[1].classes[0].id).toBe("rogue"); expect(g.players[0].classes[0].id).toBe("joker");
    g = table({ 1: ["death-knight"] }); go(g, I.deal(g, 0, 1, 10, ""), (a) => (a.title.startsWith("Death") ? { pick: ["0"] } : null)); expect(hp(g)[0]).toBe(27);
  });
  test("Angel can be revived even when alive; Paladin and Priest notice", () => {
    const g = table({ 0: ["angel"], 1: ["paladin"], 2: ["priest"] }); g.players[0].hp = 15; go(g, I.revive(g, 0, "x"));
    expect(hp(g)[0]).toBe(25); expect(g.players[1].classes[0]).toMatchObject({ perm: 1, permHeal: 1 }); expect(g.players[2].hand).toHaveLength(1);
  });
  test("Thief steals instead of drawing", () => {
    const g = table({ 0: ["thief"] }, { 1: ["shield"] }); go(g, I.draw(g, 0), () => ({ pick: ["1"] })); expect(g.players[0].hand[0].id).toBe("shield"); expect(g.players[1].hand).toHaveLength(0);
  });
  test("Berserker: hand-limit 1 for all players, until it stops working", () => {
    const hands = { 0: ["shield", "bless"], 1: ["shield", "bless"], 2: ["shield", "bless"] };
    const left = (g: Game) => [0, 1, 2].map((s) => { g.turn = s; go(g, I.turnEnd(g, s)); return g.players[s].hand.length; });
    expect(left(table({ 0: ["berserker"] }, hands))).toEqual([1, 1, 1]);
    const dead = table({ 5: ["berserker"] }, hands); dead.players[5].hp = 0; expect(left(dead)).toEqual([2, 2, 2]);
  });
  test("The hand-limit of the game counts, and is unlimited without a choice", () => {
    const left = (limit?: number, berserker = false) => {
      const g = table({ 1: berserker ? ["berserker"] : [] }, { 0: ["shield", "bless", "curse", "demote", "level-up", "assist", "supercharged"] });
      if (limit !== undefined) g.handMax = limit;
      go(g, I.turnEnd(g, 0)); return g.players[0].hand.length;
    };
    expect(left()).toBe(7);
    expect([0, 3, 4, 5].map((n) => left(n))).toEqual([7, 3, 4, 5]);
    expect([0, 3, 4, 5].map((n) => left(n, true))).toEqual([1, 1, 1, 1]);
  });
  test("Over the hand-limit you may play cards instead of discarding them", () => {
    const start = (hand: string[]) => { const g = table({}, { 0: hand }); g.handMax = 3; return g; };
    const limit = (a: Ask) => a.title.startsWith("Hand-limit");
    // Only what can be played at the end of a turn is offered. Triple class leaves three cards, so nothing is discarded.
    let g = start(["shield", "bless", "heal", "triple-class"]), offered: string[] = [];
    go(g, I.turnEnd(g, 0), (a) => { if (!limit(a)) return null; offered = a.plays.map((p) => p.id); return { play: { uid: a.plays.find((p) => p.id === "triple-class")!.uid } }; });
    expect(offered.sort()).toEqual(["heal", "triple-class"]);
    expect(g.players[0].hand.map((c) => c.id)).toEqual(["shield", "bless", "heal"]); expect(g.players[0].classes).toHaveLength(3);
    // Heal belongs to the end of the turn. The other one too many is discarded.
    g = start(["shield", "bless", "curse", "heal", "assist"]); g.players[0].hp = 10;
    const uid = (id: string) => g.players[0].hand.find((c) => c.id === id)?.uid;
    go(g, I.turnEnd(g, 0), (a) => (limit(a) ? (uid("heal") ? { play: { uid: uid("heal")! } } : { pick: [String(uid("bless"))] }) : null));
    expect(hp(g)[0]).toBe(15); expect(g.players[0].hand.map((c) => c.id)).toEqual(["shield", "curse", "assist"]);
    // A bot too plays Level up before it throws cards away.
    g = start(["shield", "bless", "curse", "level-up"]); go(g, I.turnEnd(g, 0), (a) => (limit(a) ? a.bot(0) : null));
    expect(g.players[0].classes).toHaveLength(1); expect(g.moment).toEqual({ k: "none" });
  });
  test("Goblin: others discard down to 2 classes; Berserker: hand-limit 1", () => {
    const g = table({ 1: ["goblin"], 0: ["rogue", "mage", "berserker"] }, { 0: ["shield", "bless"] }); go(g, I.turnEnd(g, 0));
    expect(g.players[0].hand).toHaveLength(1); expect(g.players[0].classes).toHaveLength(2);
  });
  test("Witch: every 5 set aside in an attack roll adds 2 to the next attack-score, and hurts", () => {
    const g = table({ 0: ["witch"] }), scores: number[] = [];
    // Two 5's now, none in the next attack, and nothing is left for the third.
    for (const dice of [[5, 5, 4, 4, 6, 6], [6, 6, 4, 4, 4, 4], [6, 6, 4, 4, 4, 4]]) {
      g.force = [...dice]; go(g, I.attack(g, 0), (a) => (a.title === "Attack roll" ? { act: "set", dice: [0, 1, 2, 3, 4, 5] } : null));
      scores.push(Number(g.log.map((l) => l.text.match(/attack-score of (\d+)/)?.[1]).filter(Boolean).at(-1)));
      if (scores.length === 1) { expect(g.players[0].classes[0].bank).toBe(4); expect(g.log.filter((l) => /Witch/.test(l.text)).length).toBeGreaterThan(0); }
    }
    expect(scores).toEqual([30, 32, 28]);
  });
  test("The class-limit of the game counts, Goblin overrules it, and it comes back when Goblin is gone", () => {
    const five = ["rogue", "mage", "bard", "thief", "monk"];
    const left = (limit: number, goblin?: "works" | "discarded" | "dead" | "inactive") => {
      const g = table({ 0: five, 1: goblin ? ["goblin"] : [] }); g.classMax = limit;
      if (goblin === "inactive") g.players[1].classes[0].inactive = true;
      if (goblin === "dead") g.players[1].hp = 0;
      if (goblin === "discarded") I.discardClass(g, g.players[1].classes[0]);
      const asked = go(g, I.turnEnd(g, 0)).filter((t) => t.startsWith("Class-limit"));
      const n = g.players[0].classes.length;
      if (n < 5) expect(asked[0]).toBe(`Class-limit ${n}: discard a class`);
      return n;
    };
    expect([2, 3, 4, 6].map((n) => left(n))).toEqual([2, 3, 4, 5]);
    expect([2, 3, 4, 6].map((n) => left(n, "works"))).toEqual([2, 2, 2, 2]);
    for (const gone of ["discarded", "dead", "inactive"] as const) expect(left(4, gone)).toBe(4);
    expect(newGame(1, NAMES).classMax).toBe(4);
  });
  test("Shared classes do not count for the class-limit, and Goblin's own player keeps the limit of the game", () => {
    const g = table({ 0: ["goblin", "mage", "bard"], 2: ["rogue"] }); g.classMax = 3;
    g.players[0].classes.push({ ...g.players[2].classes[0], uid: ++g.uid, owner: 0, shared: { of: g.players[2].classes[0].uid, until: "turn", by: 2 } });
    go(g, I.turnEnd(g, 0)); expect(g.players[0].classes).toHaveLength(4);
  });
  test("Druid's shared class goes when Druid is discarded, Enchanter's at the next turn", () => {
    const g = table({ 1: ["mage"], 2: ["enchanter", "ghost"] }, { 1: ["demote"] });
    g.classDeck = ["druid", ...g.classDeck.filter((c) => c !== "druid")];
    go(g, I.gainClass(g, 0, g.classDeck.shift()!), (a) => ({ pick: [a.options[0].id] }));
    expect(g.players[0].classes.map((c) => [c.id, !!c.shared])).toEqual([["druid", false], ["mage", true]]);
    g.turn = 2; go(g, I.turnEnd(g, 2), (a) => (a.title.startsWith("Enchanter") ? { pick: [a.options[0].id] } : null)); expect(g.players[4].classes[0]).toMatchObject({ id: "ghost", shared: { until: "turn", by: 2 } });
    go(g, I.turnStart(g, 2)); expect(g.players[4].classes).toHaveLength(0);
    g.moment = { k: "free" }; go(g, I.playCard(g, { seat: 1, play: { uid: g.players[1].hand[0].uid } }, true), (a) => ({ pick: [a.options.find((o) => o.seat === 0 || o.cls === "druid")!.id] }));
    expect(g.players[0].classes).toHaveLength(0);
  });
});

describe("sharing", () => {
  const ids = (g: Game, s: number) => g.players[s].classes.map((c) => c.id);
  const first = (a: Ask) => (a.title.startsWith("Enchanter") ? { pick: [a.options[0].id] } : null);
  test("two Enchanters on a team never give anybody a class twice, nor pass on a shared one", () => {
    const g = table({ 0: ["enchanter", "ghost"], 2: ["wizard"], 4: ["monster"] }); borrow(g, 2, "enchanter");
    g.turn = 2; go(g, I.turnEnd(g, 2), first);
    expect(ids(g, 0)).toEqual(["enchanter", "ghost", "wizard"]); expect(ids(g, 4)).toEqual(["monster", "wizard"]);
    const offered: string[] = [];
    g.turn = 0; go(g, I.turnEnd(g, 0), (a) => { if (a.title.startsWith("Enchanter")) offered.push(...a.options.map((o) => o.cls!)); return first(a); });
    expect(offered).toEqual(["ghost"]); expect(ids(g, 2)).toEqual(["wizard", "enchanter", "ghost"]); expect(ids(g, 4)).toEqual(["monster", "wizard", "ghost"]);
  });
  test("Enchanter does not ask when there is nothing new to share", () => {
    const g = table({ 0: ["enchanter"], 2: ["wizard"] }); borrow(g, 0, "wizard");
    let asked = false; g.turn = 0; go(g, I.turnEnd(g, 0), (a) => { asked ||= a.title.startsWith("Enchanter"); return null; }); expect(asked).toBe(false); expect(ids(g, 4)).toEqual([]);
  });
  test("gaining the card itself replaces the shared one", () => {
    const g = table({ 0: ["mage"] }); borrow(g, 0, "ghost"); go(g, I.gainClass(g, 0, "ghost")); expect(g.players[0].classes.map((c) => [c.id, !!c.shared])).toEqual([["mage", false], ["ghost", false]]);
  });
  test("a shared class goes for everybody when the original is discarded, but not when it only moves", () => {
    const g = table({ 0: ["enchanter", "ghost"], 1: ["mage"] }, { 1: ["demote", "mind-games"] }); g.turn = 0; go(g, I.turnEnd(g, 0), first);
    expect(ids(g, 2)).toEqual(["ghost"]); expect(ids(g, 4)).toEqual(["ghost"]);
    const play = (id: string) => go(g, I.playCard(g, { seat: 1, play: { uid: g.players[1].hand.find((c) => c.id === id)!.uid } }, true), (a) => ({ pick: [(a.options.find((o) => o.cls === "ghost") ?? a.options.find((o) => o.seat === (a.title.includes("swap it") ? 1 : g.players.findIndex((p) => p.classes.some((c) => c.id === "ghost" && !c.shared)))) ?? a.options[0]).id] }));
    g.moment = { k: "free" }; play("mind-games"); expect(ids(g, 1)).toEqual(["ghost"]); expect(ids(g, 2)).toEqual(["ghost"]); expect(ids(g, 4)).toEqual(["ghost"]);
    play("demote"); expect([1, 2, 4].map((s) => ids(g, s))).toEqual([[], [], []]);
  });
  test("what Druid shares goes when Druid moves to another player, who may share a class too", () => {
    const g = table({ 1: ["sergeant"], 2: ["ghost"] }, { 0: ["generosity"] }); go(g, I.gainClass(g, 0, "druid"), (a) => ({ pick: [a.options[0].id] })); expect(ids(g, 0)).toEqual(["druid", "sergeant"]);
    g.moment = { k: "free" }; go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), (a) => ({ pick: [(a.options.find((o) => o.cls === "druid") ?? a.options.find((o) => o.seat === 2) ?? a.options[0]).id] }));
    expect(ids(g, 0)).toEqual([]); expect(ids(g, 1)).toEqual(["sergeant"]); expect(ids(g, 2)).toEqual(["ghost", "druid", "sergeant"]);
  });
  test("Druid shares a class for whoever gets it: by Mind-games, Pirate, Joker and Merge", () => {
    /** Takes Druid whenever it is offered, and shares Sergeant with it. */
    const take: Script = (a) => {
      const o = a.options.find((x) => x.cls === (a.title.startsWith("Druid") ? "sergeant" : "druid")) ?? (a.title.startsWith("Mind-games: the first") ? a.options.find((x) => x.seat === 1) : a.title.startsWith("Mind-games: swap") ? a.options.find((x) => x.seat === 0) : undefined);
      return a.kind === "pick" ? { pick: [(o ?? a.options[0]).id] } : null;
    };
    const asks = (seen: string[]) => seen.filter((t) => t.startsWith("Druid: share")).length;
    // An enemy has Druid, and shares Sergeant with it.
    let g = table({ 0: ["ghost"], 3: ["sergeant"] }, { 0: ["mind-games"] }); go(g, I.gainClass(g, 1, "druid"), take); expect(ids(g, 1)).toEqual(["druid", "sergeant"]);
    g.moment = { k: "free" }; expect(asks(go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), take))).toBe(1);
    expect(ids(g, 1)).toEqual(["ghost"]); expect(ids(g, 0)).toEqual(["druid", "sergeant"]);
    g = table({ 0: ["pirate"], 2: ["druid"], 3: ["sergeant"] }); g.turn = 0; expect(asks(go(g, I.turnEnd(g, 0), take))).toBe(1); expect(ids(g, 0)).toEqual(["druid", "sergeant"]);
    g = table({ 0: ["druid"], 1: ["joker"], 3: ["sergeant"] }); expect(asks(go(g, I.deal(g, 0, 1, 4, ""), take))).toBe(1); expect(ids(g, 1)).toEqual(["druid", "sergeant"]);
    g = table({ 0: ["ghost"], 2: ["druid"], 3: ["sergeant"] }, { 0: ["merge"] }); g.moment = { k: "free" }; g.classDeck.unshift("shaman");
    expect(asks(go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), take))).toBe(1); expect(ids(g, 0)).toEqual(["ghost", "druid", "sergeant"]);
  });
  test("a class from another player is gained: Halfling draws and Ooze reacts, but only once classes work", () => {
    const swap = (on: boolean) => {
      const g = table({ 0: ["human"], 1: ["halfling"], 3: ["ooze"] }, { 0: ["mind-games"] }); g.classesOn = on; g.moment = { k: "free" }; dice(g, 1, 1);
      go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), (a) => (a.title.startsWith("Ooze") ? { pick: ["yes"] } : a.kind === "pick" ? { pick: [(a.options.find((o) => o.seat === (a.title.includes("first") ? 1 : 0)) ?? a.options[0]).id] } : null));
      expect(ids(g, 0)).toEqual(["halfling"]);
      return [g.players[0].hand.length, hp(g)[0], hp(g)[1]];
    };
    expect(swap(true)).toEqual([1, 27, 27]); expect(swap(false)).toEqual([0, 30, 30]);
  });
  test("an inactive Druid shares nothing for its new owner", () => {
    const g = table({ 0: ["ghost"], 2: ["druid"], 3: ["sergeant"] }, { 0: ["merge"] }); g.players[2].classes[0].inactive = true; g.moment = { k: "free" };
    expect(go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true)).some((t) => t.startsWith("Druid"))).toBe(false);
  });
  test("Ooze and Joker, who swaps when hit, do not go on forever", () => {
    const g = table({ 0: ["ooze"], 1: ["joker"] }); let times = 0;
    go(g, I.deal(g, 0, 1, 4, ""), (a) => { if (++times > 200) throw new Error("never ends"); return a.title.startsWith("Ooze") ? { pick: ["yes"] } : null; });
    expect(times).toBeLessThan(30); expect(g.players.flatMap((p) => p.classes.map((c) => c.id)).sort()).toEqual(["joker", "ooze"]);
  });
  test("what Druid shares goes when the original is discarded, and Druid stays", () => {
    const g = table({ 1: ["mage"] }); go(g, I.gainClass(g, 0, "druid"), (a) => ({ pick: [a.options[0].id] })); expect(ids(g, 0)).toEqual(["druid", "mage"]);
    I.discardClass(g, g.players[1].classes[0]); expect(ids(g, 0)).toEqual(["druid"]);
  });
  test("what a dead Enchanter shared ends when their turn would start", () => {
    const g = table({ 0: ["enchanter", "ghost"] }); g.turn = 0; go(g, I.turnEnd(g, 0), first); expect(ids(g, 2)).toEqual(["ghost"]);
    g.players[0].hp = 0; go(g, I.turn(g, 0)); expect(ids(g, 2)).toEqual([]);
  });
});

describe("ability cards", () => {
  test("Shield reduces damage by 5, also for a teammate, and not twice through a nested hit", () => {
    const g = table({ 5: ["hunter"] }, { 3: ["shield"] });
    go(g, I.deal(g, 0, 1, 12, ""), (a, x) => playIt("shield")(a, x) ?? (a.title.startsWith("Hunter") ? { pick: ["0"] } : null)); expect(hp(g)[1]).toBe(23); expect(hp(g)[0]).toBe(27);
  });
  test("Bless, Curse and Critical hit change a damage roll", () => {
    for (const [id, left] of [["bless", 30 - 14], ["curse", 30 - 6], ["critical-hit", 30 - 20]] as const) {
      const g = table({}, { 2: [id] }); dice(g, 5, 5, 1, 1, 2, 2, 1, 1, 2, 2); go(g, I.damage(g, 0, 5), playIt(id)); expect(hp(g)[1]).toBe(left);
    }
  });
  test("Dagger turns 29 into 32", () => {
    const g = table({}, { 2: ["dagger"] }); dice(g, 5, 5, 5, 5, 5, 4, 2, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1); go(g, I.attack(g, 0), playIt("dagger")); expect(hp(g)[1]).toBe(28);
  });
  test("Luck and Assist work on somebody else's throw", () => {
    let g = table({}, { 1: ["luck"] }); dice(g, 6, 6, 1, 1, 2, 2, 1, 1, 3, 3, 3, 3); go(g, I.damage(g, 0, 6), playIt("luck")); expect(hp(g)[1]).toBe(30); expect(g.force).toHaveLength(0);
    g = table({}, { 2: ["assist"] }); dice(g, 1, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3); go(g, I.damage(g, 0, 6), playIt("assist")); expect(hp(g)[1]).toBe(24);
  });
  test("any-time cards interrupt another player's roll; timed ones do not", () => {
    const g = table({ 1: ["mage"] }, { 3: ["level-up"], 5: ["shield"] }); g.moment = { k: "free" };
    expect(playable(g, 3, true)).toHaveLength(1); expect(playable(g, 3, false)).toHaveLength(0); expect(playable(g, 5, true)).toHaveLength(0);
    dice(g, 5, 5, 5, 5, 5, 5); go(g, I.attack(g, 0), playIt("level-up")); expect(g.players[3].classes).toHaveLength(1);
  });
  test("Sergeant: play it as if another player played it", () => {
    const g = table({ 2: ["sergeant"] }, { 0: ["triple-class"] }); g.moment = { k: "free" }; const c = playable(g, 0, true)[0]; expect(c.as).toEqual([0, 1, 2, 3, 4, 5]);
    go(g, I.playCard(g, { seat: 0, play: { uid: c.uid, as: 4 } }, true)); expect(g.players[4].classes.length).toBe(3); expect(g.players[0].classes).toHaveLength(0);
  });
  test("Shaman draws once per turn, in the turn of any player, and again in the next turn", () => {
    const g = table({ 1: ["shaman"], 2: ["shaman"] }); g.turn = 0;
    dice(g, 1, 2, 1, 2, 1, 1); go(g, I.attack(g, 0));
    expect(g.tally[1].uses.shaman).toEqual([1]); expect(g.tally[2].uses.shaman).toEqual([1]);
    expect(g.players[1].hand.length).toBe(1);
    g.usedTurn = []; dice(g, 1, 2, 1, 2, 1, 1); go(g, I.attack(g, 0));
    expect(g.tally[1].uses.shaman).toEqual([2]);
  });
  test("Sergeant only asks when it makes a difference who plays the card", () => {
    const asks = (id: string, classes: Record<number, string[]>, moment: Game["moment"] = { k: "free" }) => {
      const g = table({ ...classes, 2: [...(classes[2] ?? []), "sergeant"] }, { 0: [id] }); g.moment = moment;
      return sergeantMatters(g, playable(g, 0, true)[0]);
    };
    expect(asks("triple-class", {})).toBe(true); expect(asks("demote", {})).toBe(false); expect(asks("dual-class", {})).toBe(false);
    // Priest heals when its own player plays a card, so Demote is better as that ally. An enemy's Priest is no reason.
    expect(asks("demote", { 4: ["priest"] })).toBe(true); expect(asks("demote", { 0: ["priest"] })).toBe(false); expect(asks("demote", { 1: ["priest"] })).toBe(false);
    // Hunter reacts to allies: only its own player would play as somebody else.
    expect(asks("demote", { 0: ["hunter"] })).toBe(true); expect(asks("demote", { 4: ["hunter"] })).toBe(false);
    // Only possible as the player who rolls.
    expect(asks("supercharged", {}, { k: "start", seat: 4 })).toBe(true);
    const none = table({}, { 0: ["triple-class"] }); none.moment = { k: "free" }; expect(sergeantMatters(none, playable(none, 0, true)[0])).toBe(false);
  });
  test("the preview of damage is what really happens when nobody responds, and changes nothing", () => {
    const cases: [Record<number, string[]>, Record<number, string[]>, number][] = [
      [{}, {}, 6], [{ 0: ["mage"], 2: ["barbarian"] }, {}, 9], [{ 0: ["pirate"], 1: ["shield-master", "monk"] }, {}, 8], [{ 1: ["dwarf"] }, { 1: ["shield", "bless", "curse"] }, 7],
      [{ 1: ["ghost"] }, {}, 5], [{ 1: ["orc"] }, {}, 33], [{ 1: ["zombie"] }, {}, 40], [{ 2: ["rogue"] }, {}, 3], [{ 1: ["warrior"], 3: ["beast-master"] }, {}, 12], [{}, {}, 50],
    ];
    for (const [classes, hands, n] of cases) {
      const g = table(classes, hands), before = JSON.stringify(g);
      const seen = foresee(g, 0, 1, n);
      // What a player sees: the cards of others are only a number.
      const { usedTurn, usedRound, ...rest } = g; void usedTurn; void usedRound;
      expect(foresee({ ...rest, players: g.players.map((p) => ({ ...p, hand: p.seat ? p.hand.map(() => null) : p.hand })) } as unknown as Game, 0, 1, n)).toEqual(seen);
      expect(JSON.stringify(g)).toBe(before);
      const it = I.deal(g, 0, 1, n, ""), hp = 30;
      for (let r = it.next(); !r.done && r.value.t === "ask";) { const k = r.value.ask; r = it.next(k.kind === "window" ? { seat: k.seats[0], pass: true } : { seat: k.seats[0], pick: ["yes"] }); }
      expect(seen).toEqual({ lost: hp - g.players[1].hp, dies: g.players[1].hp <= 0 });
    }
    const g = table({ 2: ["human"] }); g.turn = 0;
    g.roll = { kind: "damage", seat: 0, tn: 4, dice: [], throws: 1, sum: 8, count: 2, perDie: 0, times: 1, rollovers: 0, warlock: false, cook: false };
    expect(foreseeRoll(g)).toEqual({ to: 1, lost: 10, dies: false });
  });
  test("Mystic: a card you played goes in front of a player after it has resolved, who may pick it up", () => {
    const uid = (g: Game) => g.players[0].hand[0].uid;
    const g = table({ 0: ["mystic"] }, { 0: ["scope"] }); g.moment = { k: "free" }; const c = uid(g);
    const seen = go(g, I.playCard(g, { seat: 0, play: { uid: c } }, true), (a) => ({ pick: [a.title.startsWith("Mystic") ? "2" : "5"] }));
    expect(seen).toEqual(["Scope: choose a target", "Mystic: put Scope in front of any player"]); expect(hp(g)[5]).toBe(27);
    expect(g.players[2].front.map((x) => x.uid)).toEqual([c]); expect(g.abilityDiscard).toEqual([]); expect(g.moment.k).toBe("free");
    go(g, I.turnStart(g, 2), (a) => (a.title.startsWith("You may pick up") ? { pick: [String(c)] } : null)); expect(g.players[2].hand.map((x) => x.uid)).toEqual([c]);
    // Not for a teammate's card, and with Sergeant for whoever really played it.
    const mate = table({ 2: ["mystic"] }, { 0: ["scope"] }); mate.moment = { k: "free" }; go(mate, I.playCard(mate, { seat: 0, play: { uid: uid(mate) } }, true)); expect(mate.abilityDiscard).toHaveLength(1);
    const as = table({ 0: ["mystic"], 2: ["sergeant"] }, { 0: ["scope"] }); as.moment = { k: "free" }; go(as, I.playCard(as, { seat: 0, play: { uid: uid(as), as: 2 } }, true), (a) => ({ pick: [a.options.at(-1)!.id] })); expect(as.players[5].front).toHaveLength(1);
    // A card that ends the game is just discarded.
    const end = table({ 0: ["mystic"] }, { 0: ["scope"] }); end.moment = { k: "free" }; for (const s of [1, 3, 5]) end.players[s].hp = s === 5 ? 3 : 0;
    expect(go(end, I.playCard(end, { seat: 0, play: { uid: uid(end) } }, true), () => ({ pick: ["5"] }))).toHaveLength(1); expect(end.abilityDiscard).toHaveLength(1);
  });
  test("Scope: the opposite team aims at the target, who takes 3 damage", () => {
    const g = table({}, { 0: ["scope"] }); g.moment = { k: "free" }; go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), () => ({ pick: ["5"] }));
    expect(g.players.map((p) => p.target)).toEqual([5, null, 5, null, 5, null]); expect(hp(g)).toEqual([30, 30, 30, 30, 30, 27]);
  });
  test("Stealth: whoever aims at that player aims at the next of the team, also after others die or return", () => {
    const g = table({}, { 0: ["stealth"] }); g.players[5].target = 2; g.moment = { k: "free" }; const offered: string[][] = [];
    go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), (a) => { offered.push(a.options.map((o) => o.id)); return { pick: ["2"] }; });
    expect(offered).toEqual([["2", "4"]]); expect([1, 3, 5].map((s) => mainTarget(g, s))).toEqual([4, 4, 4]);
    g.players[4].hp = 0; expect(mainTarget(g, 1)).toBe(0); g.players[4].hp = 1; expect(mainTarget(g, 1)).toBe(4);
    const last = table({}, { 0: ["stealth"] }); last.moment = { k: "free" }; last.players[2].hp = last.players[4].hp = 0; expect(playable(last, 0, true)).toHaveLength(0);
  });
  test("Triple class ends when the only class left to draw keeps being discarded against Ooze", () => {
    const g = table({ 1: ["ooze"] }, { 0: ["triple-class"] }); g.classDeck = ["beast-master"]; g.classDiscard = []; g.players[0].hp = 3; g.moment = { k: "free" }; let times = 0;
    go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), (x) => { if (++times > 200) throw new Error("never ends"); const act = x.acts.find((o) => o.id.startsWith("beast")); return act ? { act: act.id } : x.title.startsWith("Ooze") ? { pick: ["yes"] } : null; });
    expect(hp(g)[0]).toBe(3); expect(g.players[0].classes).toHaveLength(0); expect([...g.classDeck, ...g.classDiscard]).toEqual(["beast-master"]);
  });
  test("Merge takes all classes of an ally, who draws as many new ones; shared ones do not count", () => {
    const g = table({ 0: ["mage", "rogue", "bard"], 2: ["ghost", "wizard"] }, { 0: ["merge"] }); g.players[2].classes[1].bank = 3; borrow(g, 2, "monk"); g.moment = { k: "free" }; g.classDeck.unshift("shaman", "orc");
    go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true), () => ({ pick: ["2"] }));
    expect(g.players[0].classes.map((c) => c.id)).toEqual(["mage", "rogue", "bard", "ghost", "wizard"]); expect(g.players[0].classes[4].bank).toBe(3);
    expect(g.players[2].classes.filter((c) => !c.shared).map((c) => c.id)).toEqual(["shaman", "orc"]);
  });
  test("Demon draws 3 when any player dies", () => {
    const g = table({ 0: ["demon"] }); g.players[3].hp = 1; go(g, I.deal(g, 1, 3, 1, "")); expect(g.players[0].hand).toHaveLength(3);
  });
  test("Monster hits enemies who share a class, never its own team", () => {
    const g = table({ 0: ["monster"] }); for (const s of [0, 2, 3]) borrow(g, s, "tinker");
    dice(g, 2, 5, 5, 5, 5, 5, 1, 1, 1, 1, 1); go(g, I.damage(g, 0, 2)); expect(hp(g)).toEqual([30, 28, 30, 28, 30, 30]);
  });
  test("Revive: 1 health, then heals 5", () => {
    const g = table({}, { 0: ["revive"] }); g.players[2].hp = 0; g.moment = { k: "free" }; go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true)); expect(hp(g)[2]).toBe(6);
  });
  test("Symbiosis shares both ways until you play another ability card", () => {
    const g = table({ 0: ["mage"], 2: ["ghost"] }, { 0: ["symbiosis", "level-up"] }); g.moment = { k: "free" };
    go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true)); expect(g.players[0].classes.map((c) => c.id)).toEqual(["mage", "ghost"]); expect(g.players[2].classes.map((c) => c.id)).toEqual(["ghost", "mage"]);
    go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true)); expect(g.players[2].classes).toHaveLength(1);
  });
  test("round 0: ability cards only in your own turn, also as a response; from round 1 on in any turn", () => {
    const g = table({}, { 0: ["dual-class", "backstab"], 1: ["dual-class", "shield"], 2: ["level-up", "heal"] }); g.round = 0; g.classesOn = false; g.moment = { k: "free" };
    const can = (round: number, turn: number) => { g.round = round; g.turn = turn; return [0, 1, 2].map((s) => playable(g, s, true).map((p) => p.id)); };
    expect(can(0, 0)).toEqual([["dual-class"], [], []]); expect(can(0, 1)).toEqual([[], ["dual-class"], []]);
    expect(can(1, 0)).toEqual([["dual-class"], ["dual-class"], ["level-up"]]);
    // Somebody who clicks anyway: the card stays in hand.
    g.round = 0; g.turn = 0; go(g, I.playCard(g, { seat: 1, play: { uid: g.players[1].hand[0].uid } }, true)); expect(g.players[1].hand).toHaveLength(2);
    // Backstab at the end of the turn: no Shield against it, and no Heal by others.
    const offers = new Set<number>();
    go(g, I.turn(g, 0), (a) => { a.plays.forEach((p) => offers.add(p.seat)); const p = a.plays.find((x) => x.id === "backstab"); return p ? { seat: 0, play: { uid: p.uid } } : a.title.startsWith("Backstab") ? { pick: ["1"] } : null; });
    expect(hp(g)[1]).toBe(24); expect([...offers]).toEqual([0]);
  });
  test("round 0: classes are disabled and nobody attacks", () => {
    const g = table({ 0: ["tinker"] }); g.round = 0; g.classesOn = false; go(g, I.turn(g, 0)); expect(g.players[0].hand).toHaveLength(0); expect(g.roll).toBeNull(); expect(top(g)).not.toContain("attack-score");
  });
});

test("statistics: spillover counts for the attacker, hurting your own side does not", () => {
  const g = table(); g.players[1].hp = 5;
  go(g, I.deal(g, 0, 1, 12, ""));
  expect(g.tally[0]).toMatchObject({ dealt: 12, kills: 1 }); expect(g.tally[1].taken).toBe(5); expect(g.tally[3].taken).toBe(7);
  go(g, I.deal(g, 0, 2, 4, "")); go(g, I.selfDamage(g, 2, 3, "test")); go(g, I.heal(g, 4, 2, 50, "test"));
  expect(g.tally[0].dealt).toBe(12); expect(g.tally[2].taken).toBe(7); expect(g.tally[4].healed).toBe(7);
});

describe("luck", () => {
  const all = (n: number): number[][] => (n ? all(n - 1).flatMap((t) => [1, 2, 3, 4, 5, 6].map((v) => [...t, v])) : [[]]);
  const mean = (n: number, f: (t: number[]) => number) => all(n).reduce((x, t) => x + f(t), 0) / 6 ** n;
  test("every throw is worth 0 on average, whatever was rolled before", () => {
    expect(mean(4, (t) => attackLuck(t, 4, 1))).toBeCloseTo(0); expect(mean(6, (t) => attackLuck(t, 6, 2))).toBeCloseTo(0); expect(mean(2, (t) => attackLuck([...t, 6, 1, 3], 2, 1))).toBeCloseTo(0);
    expect(mean(5, (t) => damageLuck(t.map((v) => v === 4), 5, 1))).toBeCloseTo(0); expect(mean(2, (t) => damageLuck([...t.map((v) => v < 3), true, false], 2, 2))).toBeCloseTo(0);
  });
  test("an attack roll: high is lucky, and setting aside badly is not bad luck", () => {
    const roll = (...d: number[]) => { const g = table(); dice(g, ...d); go(g, I.attack(g, 0)); return g.tally[0].luck; };
    const high = roll(6, 6, 6, 6, 6, 6), low = roll(2, 2, 1, 1, 1, 3);
    expect(high.attacks).toBe(1); expect(high.attack).toBeGreaterThan(5); expect(low.attack).toBeGreaterThan(-4); expect(low.attack).toBeLessThan(-2);
    expect(estimate(high).attack).toBeGreaterThan(0.95); expect(estimate(low).attack).toBeLessThan(0.4);
    const g = table(); dice(g, ...Array(21).fill(1)); go(g, I.attack(g, 0), (a) => (a.kind === "act" ? { act: "set", dice: [g.roll!.dice.findIndex((d) => !d.held)] } : null));
    expect(g.tally[0].luck.attack).toBeLessThan(-12); expect(estimate(g.tally[0].luck).attack).toBeLessThan(0.001);
  });
  test("a damage roll: only the target number is lucky", () => {
    const roll = (tn: number, ...d: number[]) => { const g = table(); dice(g, ...d); go(g, I.damage(g, 0, tn)); return g.tally[0].luck; };
    const hit = roll(2, 2, 2, 2, 5, 6, 6, 1, 1, 1), miss = roll(2, 6, 6, 6, 6, 6, 6);
    expect(hit.damages).toEqual([1, 0]); expect(hit.damage).toBeCloseTo(3 + miss.damage);
    expect(miss.damage).toBeLessThan(0); expect(estimate(miss).damage).toBeCloseTo((5 / 6) ** 6 / 2);
    expect(estimate(miss).attack).toBeNull(); expect(estimate(miss).total).toBe(estimate(miss).damage); expect(estimate(noLuck()).total).toBeNull();
  });
  test("over many games the estimate is even: as many lucky as unlucky", () => {
    const seen: number[][] = [[], [], []];
    for (let seed = 1; seed <= 250; seed++) {
      const g = table({ 1: ["monk"], 2: ["warlock"], 3: ["sergeant"] }); g.rng = seed * 7919;
      for (const s of [0, 1, 2]) for (let i = 0; i < 5; i++) {
        const bot: Script = (a) => (a.kind === "act" ? a.bot(a.seats[0]) : null);
        go(g, I.attack(g, s), bot); go(g, I.damage(g, s, 3), bot);
        for (const p of g.players) { p.hp = 30; p.hand = []; }
      }
      for (const s of [0, 1, 2]) { const e = estimate(g.tally[s].luck); [e.attack, e.damage, e.total].forEach((x, i) => seen[i].push(x!)); }
    }
    for (const xs of seen) for (const q of [0.1, 0.25, 0.5, 0.75, 0.9]) expect(Math.abs(xs.filter((x) => x < q).length / xs.length - q)).toBeLessThan(0.07);
  });
});

describe("abilities used", () => {
  const uses = (g: Game, s: number) => g.tally[s].uses;
  test("each ability counts for whoever has the class, only when it does something", () => {
    // Rogue is an ally's, Barbarian adds nothing to 1 damage, Dwarf has no cards.
    let g = table({ 0: ["barbarian", "vampire"], 1: ["dwarf"], 2: ["rogue"] });
    go(g, I.deal(g, 0, 1, 1, ""), (a) => (a.title.startsWith("Rogue") ? { pick: ["yes"] } : null));
    expect(uses(g, 2)).toEqual({ rogue: [1] }); expect(uses(g, 1)).toEqual({}); expect(uses(g, 0)).toEqual({}); // Nobody is wounded, so Vampire did nothing either.
    g = table({ 0: ["barbarian"] }); go(g, I.deal(g, 0, 1, 3, "")); expect(uses(g, 0)).toEqual({ barbarian: [1] });
  });
  test("Witch, Shaman and Human: 5's, low dice and one per damage roll", () => {
    const g = table({ 0: ["witch"], 1: ["shaman"], 2: ["human"] }); dice(g, 5, 5, 6, 6, 6, 2, 6, 6, 6, 6, 6, 6); g.players[0].classes[0].perm = 3;
    go(g, I.attack(g, 0)); expect(uses(g, 0).witch).toEqual([2, 2]); expect(uses(g, 1).shaman).toEqual([1]);
    expect(uses(g, 2).human?.[0] ?? 0).toBe(0); dice(g, 4, 4, 1, 1, 1, 1, 1, 1, 1, 1); go(g, I.damage(g, 0, 4)); expect(uses(g, 2).human).toEqual([1]);
    expect(usesOf(g.tally[0])[0]).toMatchObject({ id: "witch", total: 2 }); // Hurting its own player is no use.
  });
  test("Sergeant counts when an ally plays a card as somebody else, Psychic when it rearranges a deck", () => {
    const g = table({ 2: ["sergeant"], 4: ["psychic"] }, { 0: ["level-up"] }); g.moment = { k: "free" };
    go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid, as: 4 } }, true)); expect(uses(g, 2).sergeant).toEqual([0, 1]); expect(uses(g, 0)["level-up"]).toEqual([1]);
    g.turn = 4; go(g, I.turnStart(g, 4), (a) => (a.title.startsWith("Psychic: look") ? { pick: ["class"] } : a.title.startsWith("Psychic: rearrange") ? { pick: ["2", "1", "0"] } : null)); expect(uses(g, 4).psychic).toEqual([0, 1]);
  });
  test("a class that never does anything shows 0, and a class that moves counts for each owner", () => {
    const g = table({}, { 0: ["generosity"] }); go(g, I.gainClass(g, 0, "tinker")); expect(uses(g, 0)).toEqual({ tinker: [0] });
    go(g, I.turnStart(g, 0)); g.moment = { k: "free" }; go(g, I.playCard(g, { seat: 0, play: { uid: g.players[0].hand[0].uid } }, true));
    expect(uses(g, 0)).toEqual({ tinker: [1], generosity: [1] }); const to = g.players.findIndex((p) => p.classes.length); expect(uses(g, to)).toEqual({ tinker: [0] });
  });
});

test("what the titles go by: damage prevented, lives saved, health given, spillover and returns", () => {
  const g = table({ 2: ["warrior"] }, { 4: ["shield"] }); const d = (s: number) => g.tally[s].deeds;
  g.players[0].hp = 8; g.players[2].hp = 30;
  go(g, I.deal(g, 1, 0, 10, ""), (a) => (a.kind === "window" && a.plays.length ? { seat: a.plays[0].seat, play: { uid: a.plays[0].uid } } : null));
  expect(d(4)).toMatchObject({ blocked: 5, saves: 1 }); expect(d(0)).toMatchObject({ hits: 1, worst: 5, deaths: 0 });
  go(g, I.heal(g, 4, 0, 5, "x")); go(g, I.heal(g, 0, 0, 5, "x")); expect(d(4).rescue).toBe(5); expect(d(0).rescue).toBe(0);
  g.players[0].hp = 3; go(g, I.deal(g, 1, 0, 7, "")); expect(d(0).deaths).toBe(1); expect(d(1).spill).toBe(4);
  go(g, I.revive(g, 0, "x", 4)); expect(d(0).back).toBe(1); expect(d(4).revived).toBe(1);
  go(g, I.deal(g, 2, 4, 3, "")); expect(d(2).friendly).toBe(3); expect(g.tally[2].dealt).toBe(0);
});

test("the draft: the other team chooses twice in a row", () => {
  expect(draftOrder({ starter: 0 })).toEqual([0, 1, 3, 2, 5, 4]);
  expect(draftOrder({ starter: 4 })).toEqual([4, 5, 1, 0, 3, 2]);
  const g = newGame(3, NAMES), it = play(g), seen: number[] = [];
  for (let r = it.next(); g.phase !== "play"; ) {
    const ask = r.value && "ask" in r.value ? r.value.ask : null;
    if (ask && g.phase === "draft") seen.push(ask.seats[0]);
    r = it.next(ask ? ask.bot(ask.seats[0]) : null);
  }
  expect(seen).toEqual(draftOrder(g));
});
