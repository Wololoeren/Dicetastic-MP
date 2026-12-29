import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { storyText } from "@/lib/story";
import { Table, type Save } from "@/net/table";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });
const seated = (save?: Save) => { const t = new Table("TEST", () => {}, save); if (!save) t.seats[0] = { ...t.seats[0], name: "Host", kind: "human", token: "h", online: true }; return t; };

test("a table with one silent human and five bots plays to the end", () => {
  const t = seated(); t.start(5);
  for (let i = 0; i < 4000 && !t.over; i++) vi.advanceTimersByTime(5000);
  expect(t.over).toBe(true);
}, 30000);

test("a saved game resumes in exactly the same position", () => {
  const t = seated(); t.start(77); t.seats[0].online = false; t.refresh();
  vi.advanceTimersByTime(150000);
  while (t.view(0).waiting.length === 0 && !t.over) vi.advanceTimersByTime(100);
  const save = JSON.parse(JSON.stringify(t.save())) as Save;
  const again = seated(save); again.resume();
  expect(JSON.stringify(again.g)).toBe(JSON.stringify(t.g));
}, 30000);

test("nobody sees another hand, the decks or the random seed", () => {
  const t = seated(); t.start(9); vi.advanceTimersByTime(200000);
  const v = t.view(0), text = JSON.stringify(v);
  expect(v.g.players.filter((p) => p.hand).map((p) => p.seat)).toEqual([0]);
  for (const key of ["rng", "classDeck", "abilityDeck"]) expect(text).not.toContain(`"${key}"`);
  expect(v.g.log.every((l) => l.only === undefined || l.only === 0)).toBe(true);
  for (const p of v.plays) expect(p.seat).toBe(0);
});

test("broken or foreign answers are ignored", () => {
  const t = seated(); t.start(3);
  for (let i = 0; i < 400 && !t.view(0).ask; i++) vi.advanceTimersByTime(250);
  const group = t.view(0).ask!.group, before = JSON.stringify(t.g!.piles);
  t.answer(3, group, { seat: 3, pick: ["0"] });
  t.answer(0, group, { seat: 0, pick: ["99"] });
  t.answer(0, group, null as never);
  t.interrupt(0, { seat: 0, play: { uid: 12345 } });
  expect(JSON.stringify(t.g!.piles)).toBe(before);
  expect(t.view(0).ask).not.toBeNull();
});

test("the statistics add up, and the log file tells the whole game without what others drew", () => {
  const t = seated(); t.start(5);
  for (let i = 0; i < 4000 && !t.over; i++) vi.advanceTimersByTime(5000);
  const v = t.view(0), lines = t.story(0), all = lines.map((l) => l.text);
  const sum = (key: "dealt" | "taken" | "healed" | "cards" | "kills") => v.g.tally.reduce((n, x) => n + x[key], 0);
  const told = (r: RegExp) => all.reduce((n, l) => n + Number(l.match(r)?.[1] ?? 0), 0);
  expect(sum("dealt")).toBeGreaterThan(0);
  expect(sum("dealt")).toBeLessThanOrEqual(sum("taken"));
  expect(sum("healed")).toBe(told(/ heals (\d+) \(/));
  expect(sum("cards")).toBe(all.filter((l) => / plays /.test(l)).length);
  expect(sum("kills")).toBeGreaterThan(0);
  expect(all[0]).toContain("Roll for starting player");
  expect(lines.every((l) => l.only === undefined || l.only === 0)).toBe(true);
  const text = storyText(v, lines, new Date(2026, 11, 28, 15, 30), "TEST");
  expect(t.over).toBe(true);
  const result = v.g.winner === "draw" ? "Draw in round" : `Team ${"AB"[v.g.winner as number]} won in round`;
  for (const part of ["28 December 2026", "Table TEST", result, "Host (you)", "--- Round 1 ---", "STATISTICS", "LUCK", all.at(-1)!]) expect(text).toContain(part);
}, 30000);
