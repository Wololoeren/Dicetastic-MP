import { expect, test } from "vitest";
import { ABILITIES, CLASS_LIST, CLASSES } from "@/game/cards";
import { newGame, play } from "@/game/engine";
import RANKS from "@/lib/titles.json";
import { COMBOS, COUNTERS } from "@/lib/pair-titles";
import { fitOf, MVP, TITLES, titles, type Ended } from "@/lib/titles";

const NAMES = ["Ann", "Ben", "Cas", "Dee", "Eli", "Flo"];
const ended = (seed: number): Ended => {
  const g = newGame(seed, NAMES), it = play(g);
  let r = it.next();
  while (!r.done) r = it.next(r.value.t === "beat" ? null : r.value.ask.bot(r.value.ask.seats[0]));
  return { ...g, players: g.players.map((p) => ({ ...p, cards: p.hand.length })) };
};
/** A game in which nothing happened, to fill in. */
const quiet = (): Ended => { const g = newGame(1, NAMES); return { ...g, winner: 0, round: 5, players: g.players.map((p) => ({ ...p, hp: 10, max: 30, cards: 0 })), tally: g.tally.map((t) => ({ ...t, dealt: 1, cards: 1 })) }; };
const got = (g: Ended, seat: number) => titles(g).find((a) => a.seat === seat)!;

test("there are over 200 titles, one for every class, each with three ranks and numbers to go by", () => {
  expect(TITLES.length).toBeGreaterThan(200);
  expect(new Set(TITLES.map((t) => t.id)).size).toBe(TITLES.length);
  expect(new Set(TITLES.map((t) => t.name)).size).toBe(TITLES.length);
  for (const c of CLASS_LIST) expect(TITLES.some((t) => t.id === c.id)).toBe(true);
  for (const t of [MVP, ...TITLES]) {
    expect(t.quote, t.id).toContain("{p}");
    expect(t.quote.match(/\{([^{}]*\|[^{}]*)\}/)?.[1].split("|"), t.id).toHaveLength(3);
    const [a, b, c] = (RANKS as Record<string, number[]>)[t.id] ?? [];
    expect(a > 0 && a < b && b < c, t.id).toBe(true);
  }
  expect(Object.keys(RANKS).filter((id) => id !== "mvp" && !TITLES.some((t) => t.id === id))).toEqual([]);
  expect(TITLES.every((t) => !(t.id in ABILITIES) || !(t.id in CLASSES))).toBe(true);
});

test("everybody gets one title of their own, and the winners have the MVP", () => {
  const seen = new Set<string>();
  for (let seed = 1; seed <= 150; seed++) {
    const g = ended(seed), all = titles(g);
    expect(all.map((a) => a.seat)).toEqual([0, 1, 2, 3, 4, 5]);
    expect(new Set(all.map((a) => a.title.id)).size).toBe(6);
    const mvp = all.filter((a) => a.title === MVP);
    expect(mvp.map((a) => g.players[a.seat].team)).toEqual(g.winner === "draw" ? [] : [g.winner]);
    for (const a of all) { expect(a.quote).toContain(NAMES[a.seat]); expect(`${a.quote} ${a.why}`).not.toMatch(/[{}|]|undefined|NaN/); seen.add(a.title.id); }
    expect(titles(g)).toEqual(all);
  }
  expect(seen.size).toBeGreaterThan(80);
}, 60000);

test("a title goes to whoever it fits best, and grows with the number", () => {
  const cards = (n: number, more = 0) => { const g = quiet(); g.tally[0].dealt = 99; g.tally[2].cards = n; g.tally[4].cards = more; return g; };
  expect(got(cards(10), 0).title).toBe(MVP);
  expect(got(cards(10), 2)).toMatchObject({ rank: 2, quote: "Cas showed extraordinary abilities.", why: "10 ability cards played" });
  expect(got(cards(30), 2)).toMatchObject({ rank: 3, quote: "Cas showed supernatural abilities." });
  expect(got(cards(5), 2).rank).toBe(1);
  expect(got(cards(12, 25), 4).title.id).toBe("cards"); expect(got(cards(12, 25), 2).title.id).not.toBe("cards");
  const g = quiet(); g.tally[1].uses = { hunter: [2, 9] }; g.tally[3].deeds.blocked = 60;
  expect(got(g, 1)).toMatchObject({ rank: 3, quote: "Ben was an extremely skilled hunter.", why: "11 Hunter abilities used" });
  expect(got(g, 3)).toMatchObject({ title: { name: "Team protector" }, rank: 3 });
});

test("50 combos and 25 counters, all of classes and abilities that exist, no pair twice", () => {
  expect([COMBOS.length, COUNTERS.length]).toEqual([50, 25]);
  const pairs = [...COMBOS, ...COUNTERS].map(([a, b]) => [a, b]);
  for (const key of pairs.flat()) { const [id, k = 0] = key.split("."); expect(CLASSES[id]?.abilities[Number(k)], key).toBeTruthy(); }
  for (const list of [COMBOS, COUNTERS]) expect(new Set(list.map(([a, b]) => [a.split(".")[0], b.split(".")[0]].sort().join())).size).toBe(list.length);
});
test("a combo counts on one player and on two allies, but not with an enemy", () => {
  const g = quiet(); g.tally[0].dealt = 99;
  g.tally[2].uses = { necromancer: [20], emo: [0, 20] };
  expect(got(g, 2)).toMatchObject({ title: { name: "Misery loves company" }, rank: 3, why: "Necromancer ×20, Emo ×20" });
  g.tally[2].uses = { necromancer: [20] }; g.tally[4].uses = { emo: [0, 20] };
  const a = titles(g).find((x) => x.title.name === "Misery loves company")!;
  expect([2, 4]).toContain(a.seat); expect(a.why).toBe(a.seat === 2 ? "Necromancer ×20, Eli’s Emo ×20" : "Emo ×20, Cas’s Necromancer ×20");
  g.tally[4].uses = {}; g.tally[1].uses = { emo: [0, 20] };
  expect(titles(g).some((x) => x.title.name === "Misery loves company")).toBe(false);
});
test("a counter has a title for both ends", () => {
  const g = quiet(); g.tally[0].dealt = 99;
  g.tally[2].uses = { "shield-master": [0, 20] }; g.tally[3].uses = { rogue: [20] };
  expect(got(g, 2)).toMatchObject({ title: { name: "Knife-proof" }, why: "Shield-Master ×20, Dee’s Rogue ×20" });
  expect(got(g, 3).title.name).toBe("Brought a knife to a shield fight");
  // Only its second ability gets in the way of Rogue.
  g.tally[2].uses = { "shield-master": [20, 0] };
  expect(titles(g).some((x) => x.title.id.includes("shield-master.1"))).toBe(false);
});

test("the fit always grows with the value", () => {
  for (const id of Object.keys(RANKS)) for (let v = 0; v < 120; v++) expect(fitOf(id, v + 1)).toBeGreaterThan(fitOf(id, v));
});
