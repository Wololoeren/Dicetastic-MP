import { newGame, play } from "@/game/engine";
import type { Answer, Ask, Game } from "@/game/types";

export const NAMES = ["Ann", "Bo", "Cy", "Di", "Ed", "Flo"];
/** Runs a game without waiting. `answer` may overrule the bots. */
export function run(seed: number, answer: (ask: Ask, g: Game) => Answer | null = () => null, check?: (g: Game) => void, setup?: (g: Game) => void): { g: Game; steps: number } {
  const g = newGame(seed, NAMES);
  setup?.(g);
  const it = play(g);
  let r = it.next(), steps = 0;
  while (!r.done) {
    if (++steps > 60000) throw new Error(`seed ${seed} does not end: ${g.log.slice(-12).map((l) => l.text).join(" | ")}`);
    const s = r.value;
    check?.(g);
    r = it.next(s.t === "ask" ? answer(s.ask, g) ?? s.ask.bot(s.ask.seats[0]) : null);
  }
  return { g, steps };
}
/** 55 class cards and 55 ability cards always exist exactly once. */
export function assertWhole(g: Game) {
  const classes = [...g.classDeck, ...g.classDiscard, ...g.players.flatMap((p) => p.classes.filter((c) => !c.shared).map((c) => c.id)), ...(g.phase === "draft" ? g.piles.filter((p) => p.taken === null).map((p) => p.cls) : [])];
  if (new Set(classes).size !== classes.length) throw new Error("a class card exists twice");
  for (const p of g.players) {
    if (p.hp > p.max || p.hp < 0 || !Number.isInteger(p.hp)) throw new Error(`${p.name} has ${p.hp}/${p.max}`);
    if (new Set(p.classes.map((c) => c.id)).size !== p.classes.length) throw new Error(`${p.name} has a class twice: ${p.classes.map((c) => c.id + (c.shared ? " (shared)" : "")).join(", ")}`);
    if (p.classes.some((c) => c.owner !== p.seat)) throw new Error("wrong owner");
  }
}
