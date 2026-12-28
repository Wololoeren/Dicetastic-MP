"use client";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ABILITIES, CLASSES } from "@/game/cards";
import saved from "@/game/stats.json";
import { addStats, effects, emptyStats, type CardStats, type Kind, type Stats, type Way } from "@/game/stats";
import { AbilityCard, ClassCard } from "./Cards";
import Sheet from "./Sheet";
import Synergy from "./Synergy";

const SAVED = saved as unknown as Stats;
const GAMES = [[2000, "2,000 games"], [10000, "10,000 games"], [50000, "50,000 games"], [200000, "200,000 games"]] as const;
const BATCH = 50;
/** Beyond this many points a card stands out. */
const FAR = 5;

const count = (n: number) => Math.round(n).toLocaleString("en");
const signed = (n: number) => `${n < -0.05 ? "−" : n > 0.05 ? "+" : ""}${Math.abs(n).toFixed(1)}`;
const share = (n: number, of: number) => `${((100 * n) / of).toFixed(1)}%`;

/** Plays games in the background, several at the same time. */
function useSimulation() {
  const [state, setState] = useState<{ stats: Stats | null; total: number; busy: boolean; error: string | null }>({ stats: null, total: 0, busy: false, error: null });
  const workers = useRef<Worker[]>([]);
  const halt = () => { workers.current.forEach((w) => w.terminate()); workers.current = []; };
  useEffect(() => halt, []);
  const run = (total: number) => {
    halt();
    let stats = emptyStats(), next = 0, shown = 0;
    const seed = Math.floor(Math.random() * 1e9);
    setState({ stats: null, total, busy: true, error: null });
    workers.current = Array.from({ length: Math.max(1, Math.min(8, Math.floor((navigator.hardwareConcurrency || 2) / 2))) }, () => {
      const w = new Worker(new URL("../game/sim.worker.ts", import.meta.url), { type: "module" });
      const more = () => { if (next < total) { w.postMessage({ seed: seed + next, games: BATCH }); next += BATCH; } };
      w.onmessage = (e: MessageEvent<Stats>) => {
        stats = addStats(stats, e.data);
        const busy = stats.games < total;
        // Not more often than somebody can read.
        if (!busy || Date.now() - shown > 400) { shown = Date.now(); setState({ stats, total, busy, error: null }); }
        if (busy) more(); else halt();
      };
      w.onerror = (e) => { halt(); setState((s) => ({ ...s, busy: false, error: `The simulation failed: ${e.message || "the worker could not start"}` })); };
      more();
      return w;
    });
  };
  const stop = () => { halt(); setState((s) => ({ ...s, busy: false })); };
  return { ...state, run, stop };
}

function download(stats: Stats) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([JSON.stringify(stats)], { type: "application/json" }));
  a.download = "stats.json";
  a.click();
  URL.revokeObjectURL(a.href);
}

export default function Statistics({ onBack, sound }: { onBack: () => void; sound: ReactNode }) {
  const sim = useSimulation();
  const [games, setGames] = useState(10000);
  const [mine, setMine] = useState(false);
  const [kind, setKind] = useState<Kind>("classes");
  const [pairs, setPairs] = useState(false);
  const [way, setWay] = useState<Way>("start");
  const [open, setOpen] = useState<string | null>(null);

  const stats = mine && sim.stats ? sim.stats : SAVED;
  const name = (id: string) => (kind === "classes" ? CLASSES : ABILITIES)[id]?.name ?? id;
  const found = effects(stats, kind, way);
  const rows = Object.entries(found).sort((a, b) => b[1].points - a[1].points);
  const missing = Object.keys(kind === "classes" ? CLASSES : ABILITIES).filter((id) => !found[id]);
  const other = stats === SAVED ? {} : effects(SAVED, kind, way);
  const reach = Math.max(FAR, ...rows.map(([, e]) => Math.abs(e.points) + e.margin));
  const at = (points: number) => `${50 + (50 * points) / reach}%`;
  // Only cards which are surely beyond the line, not those that chance may have put there.
  const far = rows.filter(([, e]) => Math.abs(e.points) - e.margin > FAR).length;
  const how = way === "start" ? "starts with" : "draws";

  return (
    <main className="app">
      <div className="topBar"><button type="button" className="barButton" onClick={onBack}>Back</button><span className="barText">Developer</span><span className="barEnd">{sound}</span></div>
      <section className="gallery">
        <h1 className="sectionTitle"><span>Statistics</span></h1>
        <div className="filters">
          <button type="button" className="barButton" aria-pressed={!pairs} onClick={() => setPairs(false)}>Single cards</button>
          <button type="button" className="barButton" aria-pressed={pairs} onClick={() => setPairs(true)}>Pairs of classes</button>
        </div>
        {pairs ? <Synergy /> : <>
        <p className="lead" style={{ margin: "0 auto" }}>How much a card changes its team&apos;s chance to win, in games between bots. The bots use the saved numbers to choose their cards.</p>

        <div className="settings">
          <label>Simulate<select value={games} disabled={sim.busy} onChange={(e) => setGames(Number(e.target.value))}>{GAMES.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select></label>
          {sim.busy ? <button type="button" className="btnGhost" onClick={sim.stop}>Stop</button>
            : <button type="button" className="btnGhost" onClick={() => { setMine(true); sim.run(games); }}>Run simulation</button>}
          {sim.stats && !sim.busy && <button type="button" className="btnGhost" onClick={() => download(sim.stats!)}>Download stats.json</button>}
        </div>
        {(sim.busy || sim.stats) && (
          <div className="simRun">
            <progress max={sim.total} value={sim.stats?.games ?? 0} aria-label="Games simulated" />
            <span>{count(sim.stats?.games ?? 0)} of {count(sim.total)} games{!sim.busy && sim.stats!.games < sim.total ? ", stopped" : ""}</span>
          </div>
        )}
        {sim.error && <p className="notice" role="alert">{sim.error}</p>}

        <div className="filters">
          {sim.stats && <>
            <button type="button" className="barButton" aria-pressed={stats === SAVED} onClick={() => setMine(false)}>Saved numbers</button>
            <button type="button" className="barButton" aria-pressed={stats !== SAVED} onClick={() => setMine(true)}>This simulation</button>
            <span className="filterGap" />
          </>}
          <button type="button" className="barButton" aria-pressed={kind === "classes"} onClick={() => setKind("classes")}>Classes</button>
          <button type="button" className="barButton" aria-pressed={kind === "abilities"} onClick={() => setKind("abilities")}>Ability cards</button>
          <span className="filterGap" />
          <button type="button" className="barButton" aria-pressed={way === "start"} onClick={() => setWay("start")}>Started with</button>
          <button type="button" className="barButton" aria-pressed={way === "drawn"} onClick={() => setWay("drawn")}>Drawn later</button>
        </div>

        <dl className="figures">
          <div><dt>Games</dt><dd>{count(stats.games)}</dd></div>
          <div><dt>Cards more than {FAR} points off</dt><dd>{far} of {rows.length}</dd></div>
          <div><dt>Rounds per game</dt><dd>{(stats.rounds / stats.games).toFixed(1)}</dd></div>
          <div><dt>Draws</dt><dd>{share(stats.draws, stats.games)}</dd></div>
          <div><dt>Wins of the starting team</dt><dd>{share(stats.starter, stats.games)}</dd></div>
        </dl>

        <div className="panel effects">
          <p className="effectNote">
            Points of win chance when a player {how} the card, compared with the average {kind === "classes" ? "class" : "ability card"}. The thin line is the 95% range.
            {stats !== SAVED && " The white mark is the saved number."}
            {kind === "classes" && way === "start" && " This includes the health of the class."}
          </p>
          <div className="effect effectAxis" aria-hidden="true"><span /><span className="effectPlot"><i style={{ left: at(-FAR) }}>−{FAR}</i><i style={{ left: at(0) }}>0</i><i style={{ left: at(FAR) }}>+{FAR}</i></span><span /></div>
          <ul>
            {rows.map(([id, e]) => (
              <li key={id}>
                <button type="button" className="effect" onClick={() => setOpen(id)} title={`${name(id)}: ${signed(e.points)} points, ±${e.margin.toFixed(1)}, ${count(e.n)} times`}>
                  <span className="effectName">{name(id)}</span>
                  <span className="effectPlot" style={{ "--far-low": at(-FAR), "--far-high": at(FAR) } as CSSProperties}>
                    <b className={e.points < 0 ? "below" : "above"} style={{ left: at(Math.min(0, e.points)), right: `calc(100% - ${at(Math.max(0, e.points))})` }} />
                    <s style={{ left: at(e.points - e.margin), right: `calc(100% - ${at(e.points + e.margin)})` }} />
                    {other[id] && <u style={{ left: at(other[id].points) }} />}
                  </span>
                  <span className="effectValue">{signed(e.points)}<small> ±{e.margin.toFixed(1)}</small></span>
                </button>
              </li>
            ))}
          </ul>
          {missing.length > 0 && <p className="effectNote">No numbers yet: {missing.map(name).join(", ")}.</p>}
        </div>
        <p className="lead">To give new numbers to the bots, run <code>npm run stats</code>, or put a downloaded <code>stats.json</code> in <code>src/game</code>. A card is only as good here as the bots play it.</p>
        </>}
      </section>
      {open && <Details id={open} kind={kind} card={stats[kind][open]} stats={stats} name={name(open)} onClose={() => setOpen(null)} />}
    </main>
  );
}

function Details({ id, kind, card, stats, name, onClose }: { id: string; kind: Kind; card: CardStats; stats: Stats; name: string; onClose: () => void }) {
  const line = (way: Way, label: string) => {
    const e = effects(stats, kind, way)[id];
    return <tr><th scope="row">{label}</th><td>{count(card[way][0])}</td><td>{e ? share(card[way][1], card[way][0]) : "–"}</td><td>{e ? `${signed(e.points)} ±${e.margin.toFixed(1)}` : "–"}</td></tr>;
  };
  const got = card.start[0] + card.drawn[0];
  return (
    <Sheet title={name} onClose={onClose}>
      <div className="cardRow">{kind === "classes" ? <ClassCard id={id} /> : <AbilityCard id={id} />}</div>
      <table className="effectTable">
        <thead><tr><th /><th scope="col">Times</th><th scope="col">Won</th><th scope="col">Points</th></tr></thead>
        <tbody>{line("start", "Started with")}{line("drawn", "Drawn later")}</tbody>
      </table>
      {kind === "abilities" && got > 0 && <p className="lead">Bots play it {(card.played / got).toFixed(2)} times for every time they get it from the deck.</p>}
    </Sheet>
  );
}
