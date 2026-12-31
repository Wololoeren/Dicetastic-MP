import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Board from "@/components/Board";
import { freeIdx, internals, newGame, playable, validAct } from "@/game/engine";
import type { ClassInst, Game } from "@/game/types";
import type { Net } from "@/net/session";
import { Table, type View } from "@/net/table";
import { NAMES } from "./sim";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

/** As it arrives at a player: through JSON, without what is hidden from them. */
const seen = (t: Table): View => JSON.parse(JSON.stringify(t.view(0)));
const draw = (view: View) => renderToString(createElement(Board, { net: { state: { emotes: [], at: 0, host: true } } as unknown as Net, view, play: () => {} }));
function seated() {
  const t = new Table("TEST", () => {});
  t.seats[0] = { ...t.seats[0], name: "Host", kind: "human", token: "h", online: true };
  t.options = { react: 0, think: 0, games: 1, classes: 4, hand: 0, speed: 1, suggest: 0 };
  return t;
}
function random(a: number) {
  return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) test(`somebody who does random things at random moments never gets stuck (${seed})`, () => {
  const R = random(seed), one = <T,>(a: T[]) => a[Math.floor(R() * a.length)], some = <T,>(a: T[], min: number, max: number) => [...a].sort(() => R() - 0.5).slice(0, min + Math.floor(R() * (max - min + 1)));
  const t = seated(); t.options.hand = seed % 2 ? 3 : 0; t.start(seed * 31);
  for (let i = 0; i < 9000 && !t.over; i++) {
    const v = seen(t), a = v.ask;
    if (a || i % 25 === 0) draw(v);
    const cards = v.g.phase === "play" ? playable({ ...v.g, players: v.g.players.map((p) => ({ ...p, hand: p.hand ?? [] })) } as unknown as Game, 0, true) : [];
    if (cards.length && R() < 0.15) { const c = one(cards); t.interrupt(0, { seat: 0, play: { uid: c.uid, as: one(c.as) } }); }
    else if (!a) vi.advanceTimersByTime(R() < 0.3 ? 150 : 1400);
    else if (a.plays.length && R() < 0.4) { const c = one(a.plays); t.answer(0, a.group, { seat: 0, play: { uid: c.uid, as: one(c.as) } }); }
    else if (a.kind === "window") t.answer(0, a.group, a.acts.length && R() < 0.5 ? { seat: 0, act: one(a.acts).id } : { seat: 0, pass: true });
    else if (a.kind === "pick") t.answer(0, a.group, { seat: 0, pick: some(a.options.map((o) => o.id), a.min, a.max) });
    else {
      const act = one(a.acts), dice = act.max ? some(freeIdx(v.g.roll!), act.min, act.max) : [];
      if (!dice.length || validAct(v.g as unknown as Game, act.id, dice)) t.answer(0, a.group, { seat: 0, act: act.id, dice });
    }
  }
  expect(t.over).toBe(true);
}, 20000);

/** Puts a table in the middle of seat 0's turn, with these cards and everybody at 30 health. */
function onTurn(hand: string[], classes: Record<number, string> = {}) {
  const t = seated(), g = newGame(3, NAMES);
  g.phase = "play"; g.round = 1; g.classesOn = true;
  for (const p of g.players) {
    p.hp = p.max = 30;
    p.classes = classes[p.seat] ? [{ uid: 800 + p.seat, id: classes[p.seat], owner: p.seat, inactive: false, perm: 0, permHeal: 0, bank: 0, fives: 0 } as ClassInst] : [];
  }
  g.players[0].hand = hand.map((id, i) => ({ uid: 500 + i, id, copy: 0 }));
  t.g = g;
  return { t, g };
}
test("Steal in hand at the end of your turn does not break the screen", () => {
  const { t, g } = onTurn(["steal"]);
  g.players[1].hand = [{ uid: 600, id: "shield", copy: 0 }];
  g.moment = { k: "end", seat: 0 };
  expect(draw(seen(t))).toContain("Steal");
});
test("Scope on an enemy whom an ally's Hunter then kills: your attack roll still works", () => {
  const { t, g } = onTurn(["scope"], { 2: "hunter" });
  g.players[1].hp = 4;
  Object.assign(t, { it: internals.turn(g, 0), count: -1 });
  (t as unknown as { next(a: null): void }).next(null);
  const wait = () => { for (let i = 0; i < 40 && !t.view(0).ask; i++) vi.advanceTimersByTime(1500); return seen(t).ask!; };
  t.answer(0, wait().group, { seat: 0, play: { uid: 500, as: 0 } });
  t.answer(0, wait().group, { seat: 0, pick: ["1"] });
  const turn = wait();
  expect(g.players[1].hp).toBe(0); expect(turn.acts.map((a) => a.id)).toEqual(["attack"]); expect(draw(seen(t))).toContain("Attack roll");
  t.answer(0, turn.group, { seat: 0, act: "attack", dice: [] });
  expect(wait().title).toBe("Attack roll"); expect(g.roll).not.toBeNull();
});
