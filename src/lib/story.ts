import { CLASSES } from "@/game/cards";
import { estimate, percent } from "@/game/luck";
import type { LogLine } from "@/game/types";
import { ranking } from "@/net/cup";
import type { View } from "@/net/table";

/** The log as a text file: who played, what happened, and the statistics. */
export function storyText(view: View, lines: LogLine[], when: Date, code?: string): string {
  const { g, you, cup } = view;
  const over = g.phase === "over";
  const out = [
    "DICETASTIC", when.toLocaleString("en-GB", { dateStyle: "long", timeStyle: "short" }), ...(code ? [`Table ${code}`] : []), ...(cup ? [`Game ${cup.game} of ${cup.games} of a tournament`] : []), `Class-limit ${g.classMax}`, "",
    !over ? `Not finished yet: round ${g.round}` : g.winner === "draw" ? `Draw in round ${g.round}` : `Team ${"AB"[g.winner as number]} won in round ${g.round}`, "",
  ];
  for (const team of [0, 1]) {
    out.push(`Team ${"AB"[team]}`);
    for (const p of g.players) if (p.team === team) out.push(`  ${p.name}${p.seat === you ? " (you)" : ""}: ${p.hp > 0 ? `${p.hp} of ${p.max} health` : "dead"}${p.classes.length ? `, ${p.classes.map((c) => CLASSES[c.id].name).join(", ")}` : ""}`);
  }
  out.push("", "LOG");
  for (const l of lines) out.push(...(l.turn ? ["", `--- ${l.text} ---`] : [l.text]));

  out.push("", "", "STATISTICS", ...lineUp([["Player", ...COLUMNS.map((c) => c.name)], ...g.players.map((p) => [p.name, ...COLUMNS.map((c) => String(g.tally[p.seat][c.key]))])]), "");
  if (over) {
    const row = (name: string, seat: number) => {
      const { luck } = g.tally[seat], l = estimate(luck);
      return [name, l.attack === null ? "–" : `${percent(l.attack)} (${signed(luck.attack)})`, l.damage === null ? "–" : `${percent(l.damage)} (${signed(luck.damage)})`, percent(l.total)];
    };
    out.push("", "LUCK", ...lineUp([["Player", ...LUCK.map((c) => c.name)], ...g.players.map((p) => row(p.name, p.seat))]), LUCK_NOTE, "");
  }
  if (cup) out.push("", "TOURNAMENT", ...lineUp([["Player", ...Array.from({ length: cup.games }, (_, i) => `Game ${i + 1}`), "Points"], ...ranking(cup.rows).map((r) => [`${r.place}. ${r.name}`, ...Array.from({ length: cup.games }, (_, i) => String(r.past[i]?.points ?? "-")), String(r.total)])]), "");
  // Windows line endings, and a mark that says UTF-8: every editor opens it right.
  return `\uFEFF${out.join("\r\n")}`;
}

function lineUp(rows: string[][]): string[] {
  const wide = rows[0].map((_, i) => Math.max(...rows.map((r) => r[i].length)));
  return rows.map((r) => r.map((x, i) => (i ? x.padStart(wide[i]) : x.padEnd(wide[i]))).join("   "));
}
/** "+3.5" or "−3.5". */
export const signed = (n: number) => `${n < -0.05 ? "−" : "+"}${Math.abs(n).toFixed(1)}`;

export const LUCK = [
  { key: "attack", name: "Attack rolls", about: "How high the dice rolled in attack rolls, and the attack-score above or below average in the whole game" },
  { key: "damage", name: "Damage rolls", about: "How often the target number was rolled in damage rolls, and the dice above or below average in the whole game" },
  { key: "total", name: "Total", about: "Both together, attack and damage rolls count equally" },
] as const;
export const LUCK_NOTE = "50% is average luck; 80% is luckier than 80 of 100 players with as many rolls. The small numbers are attack-score, and dice with the target number, above or below average.";

export const COLUMNS = [
  { key: "dealt", name: "Dealt", about: "Health taken from enemies, spillover-damage included" },
  { key: "roll", name: "Best roll", about: "The highest damage roll" },
  { key: "kills", name: "Kills", about: "Enemies killed" },
  { key: "taken", name: "Taken", about: "Health lost, self-inflicted damage included" },
  { key: "healed", name: "Healed", about: "Health given back, to anybody" },
  { key: "cards", name: "Cards", about: "Ability cards played" },
] as const;

export function saveText(name: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain;charset=utf-8" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
export function storyName(when: Date) {
  const n = (x: number) => String(x).padStart(2, "0");
  return `dicetastic-${when.getFullYear()}-${n(when.getMonth() + 1)}-${n(when.getDate())}-${n(when.getHours())}${n(when.getMinutes())}.txt`;
}
