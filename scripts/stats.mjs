// Measures how strong every card is with games between bots, on three quarters of the processor cores, and saves it for the bots and the
// Statistics page in src/game/stats.json:
//   npm run stats                      100,000 games, a few minutes
//   npm run stats -- --games 50000     fewer, so less certain
//   npm run stats -- --rounds 2        measures again with bots which already go by the new numbers
//   npm run stats -- --pairs           measures pairs of classes instead, for the Statistics page and the bots: 1,000,000 games, about 20 minutes
//   npm run stats -- --dry             only prints
import { build } from "esbuild";
import { once } from "node:events";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker, isMainThread, parentPort, workerData } from "node:worker_threads";

if (!isMainThread) {
  const sim = await import(workerData);
  parentPort.on("message", ({ fn, args }) => parentPort.postMessage(sim[fn](...args)));
} else {
  const arg = (name, otherwise) => { const i = process.argv.indexOf(`--${name}`); return i < 0 ? otherwise : Number(process.argv[i + 1]); };
  const pairs = process.argv.includes("--pairs");
  const games = arg("games", pairs ? 1000000 : 100000), rounds = arg("rounds", 1);
  if (!(games >= 1000) || !(rounds >= 1)) { console.error("--games needs at least 1000, --rounds at least 1"); process.exit(1); }
  const FILE = fileURLToPath(new URL("../src/game/stats.json", import.meta.url));
  const PAIRS = fileURLToPath(new URL("../src/game/synergy.json", import.meta.url));
  const FITS = fileURLToPath(new URL("../src/game/fits.json", import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), "dicetastic-"));
  const out = join(dir, "sim.mjs");
  const src = (f) => JSON.stringify(fileURLToPath(new URL(`../src/game/${f}.ts`, import.meta.url)));
  await build({ stdin: { contents: `export * from ${src("simulate")}; export * from ${src("stats")}; export * from ${src("pairs")};`, resolveDir: dir }, bundle: true, format: "esm", platform: "node", outfile: out });
  const url = pathToFileURL(out).href;
  const { addPairs, addStats, bonds, effects, emptyPairs, emptyStats, fitsFrom, sure, worthsFrom } = await import(url);
  const workers = Array.from({ length: Math.max(1, Math.floor(availableParallelism() * 0.75)) }, () => new Worker(new URL(import.meta.url), { workerData: url }));

  /** Splits the games in batches; every worker takes the next one when it is done. */
  const share = (fn, total, seed, rest) => {
    const size = 250, jobs = Array.from({ length: Math.ceil(total / size) }, (_, i) => [seed + i * size, Math.min(size, total - i * size), ...rest]);
    const results = [];
    let next = 0;
    const work = async (w) => {
      while (next < jobs.length) {
        w.postMessage({ fn, args: jobs[next++] });
        results.push((await once(w, "message"))[0]);
      }
    };
    return Promise.all(workers.map(work)).then(() => results);
  };
  const main = async () => {
    const before = worthsFrom(JSON.parse(readFileSync(FILE, "utf8")));
    const seed = Math.floor(Math.random() * 1e9);
    if (pairs) {
      const t = Date.now();
      const p = (await share("simulatePairs", games, seed, [before])).reduce(addPairs, emptyPairs());
      console.log(`${p.games} games in ${Math.round((Date.now() - t) / 1000)} s`);
      const show = (b) => `${b.a} + ${b.b}`.padEnd(30) + `${b.points.toFixed(1).padStart(6)} ±${b.margin.toFixed(1)}${sure(b) ? "" : "  (may be luck)"}`;
      for (const [how, title] of [["same", "On one player"], ["ally", "Allies"], ["enemy", "Against each other: the first does better"]]) {
        const all = bonds(p, how);
        console.log(`\n${title}: ${all.filter(sure).length} of ${all.length} pairs are more than luck\n${all.slice(0, 15).map(show).join("\n")}`);
        if (how !== "enemy") console.log(`...\n${all.slice(-15).map(show).join("\n")}`);
      }
      if (!process.argv.includes("--dry")) {
        writeFileSync(PAIRS, `${JSON.stringify(p)}\n`);
        writeFileSync(FITS, `${JSON.stringify(fitsFrom(p))}\n`);
        console.log("\nSaved src/game/synergy.json for the Statistics page and src/game/fits.json for the bots");
      }
      return;
    }
    let stats, worths = before;
    for (let i = 0; i < rounds; i++) {
      const t = Date.now();
      stats = (await share("simulate", games, seed + i * games, [worths])).reduce(addStats, emptyStats());
      worths = worthsFrom(stats);
      console.log(`Round ${i + 1}: ${stats.games} games in ${Math.round((Date.now() - t) / 1000)} s, ${(stats.rounds / games).toFixed(1)} rounds each, ${(100 * stats.draws / games).toFixed(1)}% draws, starting team ${(100 * stats.starter / games).toFixed(1)}%`);
    }
    for (const kind of ["classes", "abilities"]) {
      const drawn = effects(stats, kind, "drawn");
      console.log(`\n${kind}: win chance in points, started with / drawn later`);
      for (const [id, e] of Object.entries(effects(stats, kind, "start")).sort((a, b) => b[1].points - a[1].points)) console.log(`${id.padEnd(15)} ${e.points.toFixed(1).padStart(6)} ±${e.margin.toFixed(1)}  ${(drawn[id]?.points ?? NaN).toFixed(1).padStart(6)} ±${drawn[id]?.margin.toFixed(1)}`);
    }
    const n = Math.min(games, 40000);
    const score = (await share("duel", n, seed + rounds * games, [worths, before])).reduce((a, b) => a + b, 0) / Math.ceil(n / 250);
    console.log(`\nBots with these numbers win ${(100 * score).toFixed(1)}% against bots with the previous ones (${n} drafted games, ±${(98 / Math.sqrt(n)).toFixed(1)}).`);
    if (!process.argv.includes("--dry")) {
      const rows = (o) => Object.entries(o).map(([id, c]) => `    ${JSON.stringify(id)}: ${JSON.stringify(c)}`).join(",\n");
      writeFileSync(FILE, `{\n  "games": ${stats.games}, "draws": ${stats.draws}, "rounds": ${stats.rounds}, "starter": ${stats.starter},\n  "classes": {\n${rows(stats.classes)}\n  },\n  "abilities": {\n${rows(stats.abilities)}\n  }\n}\n`);
      console.log("Saved src/game/stats.json");
    }
  };
  try {
    await main();
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
    rmSync(dir, { recursive: true, force: true });
  }
}
