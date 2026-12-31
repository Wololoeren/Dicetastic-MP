import { expect, test } from "vitest";
import { attackDice, byWorth, damageAct, fitPoints, healTarget, mergeTarget, replaceable, reviveTarget, richest, scoreCut, sharingHurts, stealthTarget, warlockCost } from "@/game/bot";
import { newGame } from "@/game/engine";
import type { Game, Roll } from "@/game/types";
import { NAMES } from "./sim";

function table(classes: Record<number, string[]> = {}): Game {
  const g = newGame(1, NAMES);
  g.phase = "play"; g.round = 1; g.classesOn = true;
  for (const p of g.players) {
    p.hp = p.max = 30;
    p.classes = (classes[p.seat] ?? []).map((id) => ({ uid: ++g.uid, id, owner: p.seat, inactive: false, perm: 0, permHeal: 0, bank: 0, fives: 0 }));
  }
  return g;
}
const roll = (g: Game, kind: Roll["kind"], dice: number[], o: Partial<Roll> = {}) => {
  g.roll = { kind, seat: 0, tn: 0, dice: dice.map((v) => ({ v, held: false, hit: false })), throws: 1, sum: 0, count: 0, perDie: 0, times: 1, rollovers: 0, warlock: false, cook: false, ...o };
};
const faces = (g: Game, idx: number[]) => idx.map((i) => g.roll!.dice[i].v).sort();

test("Witch sets aside 5's which another player would roll again", () => {
  const score = { sum: 12 };
  const plain = table(), witch = table({ 0: ["witch"] });
  roll(plain, "attack", [6, 5, 2, 1], score); roll(witch, "attack", [6, 5, 2, 1], score);
  expect(faces(plain, attackDice(plain, 0).dice)).toEqual([6]);
  expect(faces(witch, attackDice(witch, 0).dice)).toEqual([5, 6]);
});
test("a low last die is worth keeping for the first card from Shaman, not after that", () => {
  const last = (classes: Record<number, string[]>, held: number) => {
    const g = table(classes); roll(g, "attack", [6, 6, 2, held], { sum: 10 }); g.roll!.dice[3].held = true;
    return faces(g, attackDice(g, 0).dice);
  };
  expect(last({}, 6)).toEqual([6, 6]);
  expect(last({ 2: ["shaman"] }, 6)).toEqual([2, 6, 6]);
  expect(last({ 2: ["shaman"] }, 1)).toEqual([6, 6]);
  expect(last({ 1: ["shaman"] }, 6)).toEqual([6, 6]);
});
test("Warlock and Luck reroll a low last die, and there is always a die to reroll", () => {
  const g = table({ 0: ["warlock"] });
  roll(g, "attack", [1], { sum: 28 });
  const { reroll } = attackDice(g, 0, true);
  expect(faces(g, reroll.dice)).toEqual([1]); expect(reroll.gain).toBeGreaterThan(warlockCost(g, 0));
  roll(g, "attack", [6], { sum: 30 });
  expect(attackDice(g, 0, true).reroll.dice.length).toBe(1);
  g.players[0].hp = 2;
  expect(warlockCost(g, 0)).toBe(99);
});
test("Elf lowers a score only when that brings more: 33 to 31 for Bard", () => {
  expect(scoreCut(table({ 0: ["bard"] }), 0, 33)).toBe(2);
  expect(scoreCut(table(), 0, 36)).toBe(0);
});
test("healing goes to the hurt, and overheals Angel when nobody is", () => {
  const g = table({ 2: ["angel"] });
  expect(healTarget(g, 0, [0, 1, 2, 3, 4, 5], 2)).toBe(2);
  g.players[4].hp = 5;
  expect(healTarget(g, 0, [0, 1, 2, 3, 4, 5], 5)).toBe(4);
});
test("a dead ally is revived before a living Angel, and never an enemy", () => {
  const g = table({ 2: ["angel"] });
  g.players[4].hp = 0; g.players[1].hp = 0;
  expect(reviveTarget(g, 0, [1, 2, 4])).toBe(4);
  expect(reviveTarget(g, 0, [1])).toBeNull();
});
test("stealing takes from the enemy with the most cards", () => {
  const g = table();
  g.players[1].hand = g.abilityDeck.splice(0, 1); g.players[5].hand = g.abilityDeck.splice(0, 3); g.players[2].hand = g.abilityDeck.splice(0, 5);
  expect(richest(g, 0, [1, 2, 5])).toBe(5); expect(richest(g, 0, [2])).toBeNull();
});
test("Werewolf improves other classes before giving up itself", () => {
  expect(replaceable(table({ 0: ["werewolf", "demon"] }), 0)?.id).toBe("demon");
  expect(replaceable(table({ 0: ["werewolf", "shaman"] }), 0)?.id).toBe("werewolf");
});
test("nothing is shared while an enemy Monster would hit whoever shares", () => {
  expect(sharingHurts(table({ 1: ["monster"] }), 0)).toBe(true); expect(sharingHurts(table({ 4: ["monster"] }), 0)).toBe(false);
});
test("Stealth hides the hurt player whom enemies aim at", () => {
  const g = table();
  g.players[2].hp = 6; g.players[4].hp = 26;
  expect(stealthTarget(g, [0, 2, 4])).toBe(2);
  g.players[1].target = 4; // Nobody aims at 2 any more.
  expect(stealthTarget(g, [0, 4])).toBe(4);
});
test("Merge takes the ally with the most classes", () => {
  expect(mergeTarget(table({ 2: ["mage"], 4: ["rogue", "bard"] }), [2, 4])).toBe(4);
});
test("Medusa and Ranger use dice that would not count", () => {
  const g = table({ 0: ["medusa", "ranger"] });
  const act = (id: string) => [{ id, label: id, min: 1, max: 6 }];
  roll(g, "damage", [3, 1, 6, 6, 5, 5], { tn: 4 });
  expect(faces(g, damageAct(g, 0, act("medusa")).dice)).toEqual([1, 3]);
  roll(g, "damage", [1, 2, 3, 5, 5, 5], { tn: 4 });
  expect(faces(g, damageAct(g, 0, act("ranger")).dice)).toEqual([1, 2, 3]);
});
test("a class is worth more with the right allies, and less against its counter", () => {
  const g = table({ 2: ["necromancer"], 4: ["mage"], 1: ["druid"] });
  expect(fitPoints(g, "emo", 0)).toBeGreaterThan(5);
  expect(fitPoints(g, "shaman", 0)).toBeLessThan(fitPoints(table({ 2: ["necromancer"], 4: ["mage"] }), "shaman", 0) - 3);
  // The other side sees the same pair the other way around.
  expect(fitPoints(table({ 1: ["druid"] }), "shaman", 0)).toBeCloseTo(-fitPoints(table({ 1: ["shaman"] }), "druid", 0));
  expect(byWorth(g.players[4].classes, g).length).toBe(1);
});
test("a damage roll sets aside every target number, but Monk throws a 1 again when the target number is high", () => {
  const plain = table(), monk = table({ 0: ["monk"] });
  roll(plain, "damage", [5, 5, 5, 2, 2, 2], { tn: 5 }); expect(damageAct(plain, 0, [])).toEqual({ act: "go", dice: [] });
  roll(monk, "damage", [6, 1, 1, 2, 2, 2], { tn: 9 }); expect(damageAct(monk, 0, [])).toEqual({ act: "go", dice: [0] });
  roll(monk, "damage", [1, 1, 3, 3, 4, 4], { tn: 9 }); expect(damageAct(monk, 0, []).dice).toHaveLength(1);
  roll(monk, "damage", [1, 2, 3, 3, 4, 4], { tn: 9 }); expect(damageAct(monk, 0, [], true)).toEqual({ act: "on", dice: [] });
});
test("with Monk a 1 is worth less than the target number, so Cook turns it into a 6", () => {
  const g = table({ 0: ["monk", "cook"] }), acts = [{ id: "cook", label: "", min: 1, max: 1 }];
  roll(g, "damage", [1, 6, 3, 3, 2, 2], { tn: 9 }); expect(damageAct(g, 0, acts)).toEqual({ act: "cook", dice: [0] });
  roll(g, "damage", [1, 6, 3, 3, 2, 2], { tn: 1 }); expect(damageAct(g, 0, acts)).toEqual({ act: "cook", dice: [1] });
});
