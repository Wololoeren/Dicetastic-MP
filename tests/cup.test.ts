import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import Board from "@/components/Board";
import { storyText } from "@/lib/story";
import { newCup, ranking, scores } from "@/net/cup";
import type { Net } from "@/net/session";
import { Table, type Save } from "@/net/table";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test("teams never come back, and everybody plays with everybody as evenly as possible", () => {
  for (const games of [3, 5, 7]) for (let i = 0; i < 20; i++) {
    const cup = newCup(games);
    let now = [0, 1, 2, 3, 4, 5];
    const teams = [now, ...cup.plan.map((moves) => (now = moves.map((from) => now[from])))];
    expect(teams).toHaveLength(games);
    for (const t of teams) expect([...t].sort()).toEqual([0, 1, 2, 3, 4, 5]);
    const side = (t: number[]) => { const a = t.filter((_, s) => s % 2 === 0), b = t.filter((_, s) => s % 2); return (a.includes(0) ? a : b).sort().join(); };
    expect(new Set(teams.map(side)).size).toBe(games);
    const pairs: number[] = [];
    for (let a = 0; a < 6; a++) for (let b = a + 1; b < 6; b++) pairs.push(teams.filter((t) => t.indexOf(a) % 2 === t.indexOf(b) % 2).length);
    expect(Math.max(...pairs)).toBeLessThanOrEqual({ 3: 2, 5: 3, 7: 4 }[games]!);
    expect(Math.min(...pairs)).toBeGreaterThanOrEqual({ 3: 0, 5: 1, 7: 2 }[games]!);
  }
});

test("everybody on the winning team gets the health of the team, a draw gives nothing", () => {
  const g = { winner: 1 as const, players: [0, 20, 0, 0, 0, 30].map((hp, seat) => ({ seat, team: seat % 2, hp })), tally: Array.from({ length: 6 }, () => ({ dealt: 7 })) };
  expect(scores(g as never).map((s) => s.points)).toEqual([0, 50, 0, 50, 0, 50]);
  expect(scores({ ...g, winner: "draw" } as never).map((s) => s.points)).toEqual([0, 0, 0, 0, 0, 0]);
});

test("equal points: more games won, then more damage, then a shared place", () => {
  const row = (seat: number, ...past: [number, number][]) => ({ seat, name: `P${seat}`, past: past.map(([points, dealt]) => ({ points, dealt })) });
  const r = ranking([row(0, [40, 9], [0, 9]), row(1, [20, 1], [20, 1]), row(2, [40, 9], [0, 10]), row(3, [0, 5], [0, 5]), row(4, [0, 5], [0, 5]), row(5, [41, 0], [0, 0])]);
  expect(r.map((x) => [x.seat, x.place])).toEqual([[5, 1], [1, 2], [2, 3], [0, 4], [3, 5], [4, 5]]);
});

test("a whole tournament: points follow the player, also through a reload", () => {
  const seated = (save?: Save) => new Table("TEST", () => {}, save);
  const human = { kind: "human" as const, online: false, auto: [] };
  let t = seated();
  t.seats[0] = { ...human, name: "Ann", token: "a" };
  t.seats[3] = { ...human, name: "Ben", token: "b" };
  t.options = { react: 0, think: 0, games: 3, classes: 3, hand: 5, speed: 1, suggest: 0 };
  t.start(11);
  const names = t.seats.map((s) => s.name).sort(), sum: Record<string, number> = {};
  for (let game = 1; game <= 3; game++) {
    for (let i = 0; i < 4000 && !t.over; i++) { if (i === 3) expect(t.mix()).toBeNull(); vi.advanceTimersByTime(5000); }
    expect(t.over).toBe(true);
    const g = t.g!, health = g.players.filter((p) => p.team === g.winner).reduce((n, p) => n + p.hp, 0);
    for (const p of g.players) sum[p.name] = (sum[p.name] ?? 0) + (p.team === g.winner ? health : 0);
    expect(g.classMax).toBe(3); expect(g.handMax).toBe(5);
    // The host reloads on the end screen.
    t.stop();
    t = seated(JSON.parse(JSON.stringify(t.save())));
    t.resume();
    const v = t.view(0);
    expect(v.cup!.game).toBe(game);
    expect(Object.fromEntries(ranking(v.cup!.rows).map((r) => [r.name, r.total]))).toEqual(sum);
    const html = renderToString(createElement(Board, { net: { state: { emotes: [], at: 0, host: true } } as unknown as Net, view: v, play: () => {} }));
    expect(html).toContain(game < 3 ? "Next game" : "Play again");
    expect(/wins the tournament|share the win/.test(html)).toBe(game === 3);
    expect(storyText(v, t.story(0), new Date())).toContain("TOURNAMENT");
    const before = t.seats.map((s) => s.name), next = v.cup!.next, moves = t.mix();
    expect(moves).toEqual(next);
    if (game === 3) { expect(moves).toBeNull(); break; }
    expect(t.seats.map((s) => s.name)).toEqual(moves!.map((from) => before[from]));
    t.start(game * 100);
    expect(t.g!.players.map((p) => p.name)).toEqual(t.seats.map((s) => s.name));
    expect(t.view(0).cup!.rows.every((r) => r.past.length === game)).toBe(true);
  }
  expect(t.seats.map((s) => s.name).sort()).toEqual(names);
  expect(t.seats.find((s) => s.name === "Ben")!.token).toBe("b");
}, 60000);
