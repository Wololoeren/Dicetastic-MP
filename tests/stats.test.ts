import { expect, test } from "vitest";
import { ABILITY_LIST, CLASS_LIST } from "@/game/cards";
import { bonds, bondsOf, emptyPairs, pairAt } from "@/game/pairs";
import { simulate, simulatePairs } from "@/game/simulate";
import { addStats, effects, emptyStats, worthsFrom, type Stats } from "@/game/stats";
import saved from "@/game/stats.json";
import fits from "@/game/fits.json";

test("simulations count every game and starting card, and batches add up to the same as one run", () => {
  const all = simulate(100, 60);
  expect(addStats(addStats(emptyStats(), simulate(100, 25)), simulate(125, 35))).toEqual(all);
  const sum = (o: Stats["classes"], i: 0 | 1) => Object.values(o).reduce((n, c) => n + c.start[i], 0);
  expect([all.games, sum(all.classes, 0), sum(all.abilities, 0)]).toEqual([60, 360, 360]);
  // Three players win and three lose, or all six draw: always half.
  expect(sum(all.classes, 1)).toBe(180);
  expect(Object.values(all.abilities).some((c) => c.played > 0)).toBe(true);
}, 60000);
test("effects are points above or below the average card", () => {
  const s = emptyStats();
  s.classes.mage.start = [100, 60]; s.classes.rogue.start = [100, 40];
  const e = effects(s, "classes", "start");
  expect(Object.keys(e).sort()).toEqual(["mage", "rogue"]);
  expect(e.mage.points).toBeCloseTo(10); expect(e.rogue.points).toBeCloseTo(-10); expect(e.mage.margin).toBeCloseTo(9.8);
});
test("the saved statistics cover every card, so no bot has to guess (else: npm run stats)", () => {
  const w = worthsFrom(saved as unknown as Stats);
  for (const c of CLASS_LIST) { expect(w.classes[c.id], c.id).toBeGreaterThanOrEqual(0); expect(w.startClasses[c.id], c.id).toBeTypeOf("number"); }
  for (const c of ABILITY_LIST) { expect(w.abilities[c.id], c.id).toBeGreaterThanOrEqual(0); expect(w.startAbilities[c.id], c.id).toBeTypeOf("number"); }
});

test("pairs: every game counts 6 on one player, 24 between allies and 36 between enemies", () => {
  const p = simulatePairs(7, 40), sum = (x: number[]) => x.reduce((a, b) => a + b, 0);
  expect([sum(p.alone.n), sum(p.same.n), sum(p.ally.n), sum(p.enemy.n)]).toEqual([12, 6, 24, 36].map((n) => n * 40));
  expect(sum(p.alone.won)).toBe(240);
  expect(new Set(p.ids.flatMap((_, i) => p.ids.flatMap((_, j) => (i < j ? [pairAt(p, i, j)] : [])))).size).toBe(p.same.n.length);
  expect(pairAt(p, 3, 9)).toBe(pairAt(p, 9, 3));
});
test("pairs: a bond is what is left after the strength of both classes", () => {
  const p = emptyPairs(), at = pairAt(p, 0, 1);
  p.alone = { n: p.ids.map(() => 100), won: p.ids.map((_, i) => (i === 0 ? 60 : 50)) };
  p.ally.n[at] = 100; p.ally.won[at] = 75; p.enemy.n[at] = 100; p.enemy.won[at] = 40;
  expect(bonds(p, "ally")[0]).toMatchObject({ a: p.ids[0], b: p.ids[1] }); expect(bonds(p, "ally")[0].points).toBeCloseTo(15);
  // The first should win 60% but wins 40%: the second counters it.
  const e = bonds(p, "enemy");
  expect(e[0]).toMatchObject({ a: p.ids[1], b: p.ids[0] }); expect(e[0].points).toBeCloseTo(20);
  expect(bondsOf(e, p.ids[0], "enemy")[0].points).toBeCloseTo(-20);
});
test("the bots know the pairs of every class (else: npm run stats -- --pairs)", () => {
  expect(fits.ids).toEqual(CLASS_LIST.map((c) => c.id));
  for (const t of [fits.same, fits.ally, fits.enemy]) { expect(t.length).toBe(1485); expect(t.every(Number.isInteger)).toBe(true); }
});
