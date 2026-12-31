// Measures in games between bots how often every value of every title happens, and saves from where it has rank 1, 2 and 3 in
// src/lib/titles.json. Run it after changes to the rules or the titles:
//   npm run titles                     12,000 games, less than a minute
//   npm run titles -- --dry            only prints, with how often every title is given
import { build } from "esbuild";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

/** The part of all players for whom the title is possible at all who reach rank 1, 2 and 3. */
const PARTS = [0.4, 0.12, 0.025];
const GAMES = 12000;
/** Set by hand: numbers that were asked for, and scales with an end. */
const FIXED = { cards: [4, 10, 18], hunter: [3, 7, 11], scratch: [60, 85, 100], hair: [3, 5, 7] };
/** How many games to balance the titles with, how often, and the biggest head start. */
const BALANCE = 4000, TIMES = 40;
/** Two classes that met are rarer and more fun than most, so they may push others aside. */
const most = (id) => (/[+<>]/.test(id) ? 2 : 1);

if (!isMainThread) {
  const { measure } = await import(workerData.url);
  parentPort.postMessage(measure(workerData.from, workerData.games));
} else {
  const dir = mkdtempSync(join(tmpdir(), "dicetastic-"));
  const at = (f) => fileURLToPath(new URL(`../src/${f}`, import.meta.url));
  const outfile = join(dir, "titles.mjs");
  await build({
    bundle: true, format: "esm", platform: "node", outfile, alias: { "@": at("") },
    stdin: { resolveDir: dir, contents: `
      import { newGame, play } from ${JSON.stringify(at("game/engine.ts"))};
      import { factsOf, MVP, TITLES, titles } from ${JSON.stringify(at("lib/titles.ts"))};
      export { scoreOf } from ${JSON.stringify(at("lib/titles.ts"))};
      export function measure(from, games) {
        const values = {}, ends = [];
        for (let k = from; k < from + games; k++) {
          const g = newGame(k, ["1", "2", "3", "4", "5", "6"]), it = play(g);
          let r = it.next();
          while (!r.done) r = it.next(r.value.t === "beat" ? null : r.value.ask.bot(r.value.ask.seats[0]));
          const end = { ...g, players: g.players.map((p) => ({ ...p, cards: p.hand.length })) };
          const mvp = titles(end).find((a) => a.title === MVP)?.seat, one = [];
          for (const f of factsOf(end)) for (const t of [MVP, ...TITLES]) {
            const v = t.value(f);
            if (v > 0) (values[t.id] ??= []).push(v);
            if (v > 0 && (t === MVP ? f.p.seat === mvp : f.p.seat !== mvp)) one.push([f.p.seat, t.id, v]);
          }
          ends.push(one);
        }
        return { values, ends };
      }` },
  });
  const n = Math.max(1, Math.floor(availableParallelism() * 0.75)), size = Math.ceil(GAMES / n), seed = Math.floor(Math.random() * 1e9);
  const parts = await Promise.all(Array.from({ length: n }, (_, i) => new Promise((ok, no) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { url: pathToFileURL(outfile).href, from: seed + i * size, games: size } });
    w.on("message", ok); w.on("error", no);
  })));
  const { scoreOf } = await import(pathToFileURL(outfile).href);
  rmSync(dir, { recursive: true, force: true });
  const values = {}, ends = parts.flatMap((p) => p.ends);
  for (const p of parts) {
    for (const [id, v] of Object.entries(p.values)) values[id] = (values[id] ?? []).concat(v);
  }
  const ranks = {};
  for (const [id, all] of Object.entries(values)) {
    all.sort((a, b) => b - a);
    let last = 0;
    // Whole numbers, each higher than the one before.
    ranks[id] = FIXED[id] ?? PARTS.map((part) => (last = Math.max(last + 1, all[Math.floor(all.length * part)])));
  }
  const games = size * n;
  const fit = ([a, b, c], v) => (v < a ? v / a : v < b ? 1 + (v - a) / (b - a) : v < c ? 2 + (v - b) / (c - b) : 4 - c / v);
  const start = Object.fromEntries(Object.keys(ranks).map((id) => [id, 0]));
  /** The same choice as in titles.ts, for games that were played before. */
  const give = (some) => {
    const got = Object.fromEntries(Object.keys(ranks).map((id) => [id, [0, 0, 0]]));
    for (const end of some) {
      const all = end.map(([seat, id, v]) => { const f = fit(ranks[id], v); return { seat, id, f, score: id === "mvp" ? 99 : scoreOf(f, start[id]) }; }).sort((a, b) => b.score - a.score);
      const seats = new Set(), ids = new Set();
      for (const x of all) if (!seats.has(x.seat) && !ids.has(x.id)) { seats.add(x.seat); ids.add(x.id); got[x.id][Math.min(3, Math.max(1, Math.floor(x.f))) - 1]++; }
    }
    return got;
  };
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  // Titles for everybody may be given more often than those for one class, but not in the same measure.
  const share = Object.fromEntries(Object.keys(ranks).filter((id) => id !== "mvp").map((id) => [id, (values[id].length / games / 6) ** 0.35]));
  const total = sum(Object.values(share));
  for (let i = 0; i < TIMES; i++) {
    const got = give(ends.slice(0, BALANCE));
    for (const id in share) start[id] = Math.max(-most(id), Math.min(most(id), start[id] + 0.2 * Math.log((share[id] / total * 5 * BALANCE + 5) / (sum(got[id]) + 5))));
  }
  const given = give(ends.slice(BALANCE));
  const later = games - BALANCE;
  for (const id in ranks) ranks[id] = [...ranks[id], Number(start[id].toFixed(2))];
  console.log("title".padEnd(18), "ranks from".padEnd(16), "possible for".padEnd(14), "start  given in % of the games (rank 1 / 2 / 3)");
  for (const id of Object.keys(ranks).sort((a, b) => (given[b] ?? [0]).reduce((x, y) => x + y, 0) - (given[a] ?? [0]).reduce((x, y) => x + y, 0))) {
    const got = given[id] ?? [0, 0, 0];
    console.log(id.padEnd(18), ranks[id].slice(0, 3).join(" / ").padEnd(16), `${((100 * values[id].length) / games / 6).toFixed(1)}%`.padEnd(14), ranks[id][3].toFixed(2).padStart(5), `${((100 * got.reduce((x, y) => x + y, 0)) / later).toFixed(1)}  (${got.map((x) => ((100 * x) / later).toFixed(1)).join(" / ")})`);
  }
  if (!process.argv.includes("--dry")) writeFileSync(at("lib/titles.json"), `{\n${Object.keys(ranks).sort().map((id) => `  ${JSON.stringify(id)}: [${ranks[id].join(", ")}]`).join(",\n")}\n}\n`);
}
