"use client";
import { useMemo, useState, type CSSProperties } from "react";
import { CLASSES } from "@/game/cards";
import { bonds, bondsOf, sure, type Bond, type Pairs, type Relation } from "@/game/pairs";
import saved from "@/game/synergy.json";
import { ClassCard } from "./Cards";
import Sheet from "./Sheet";

const SAVED = saved as Pairs;
const HOW: [Relation, string][] = [["same", "On one player"], ["ally", "Allies"], ["enemy", "Against enemies"]];
const TOP = 15;
const name = (id: string) => CLASSES[id]?.name ?? id;
const signed = (n: number) => `${n < -0.05 ? "−" : n > 0.05 ? "+" : ""}${Math.abs(n).toFixed(1)}`;

/** Which classes do better, or worse, together or against each other than each does by itself. */
export default function Synergy() {
  const [how, setHow] = useState<Relation>("ally");
  const [cls, setCls] = useState("");
  const [open, setOpen] = useState<Bond | null>(null);
  const all = useMemo(() => bonds(SAVED, how), [how]);
  const mine = cls ? bondsOf(all, cls, how) : null;
  const reach = Math.max(3, ...(mine ?? [...all.slice(0, TOP), ...all.slice(-TOP)]).map((b) => Math.abs(b.points) + b.margin));
  const at = (points: number) => `${50 + (50 * points) / reach}%`;
  const label = (b: Bond) => (mine ? name(b.b) : how === "enemy" ? `${name(b.a)} beats ${name(b.b)}` : `${name(b.a)} + ${name(b.b)}`);
  const list = (rows: Bond[]) => (
    <ul>
      {rows.map((b) => (
        <li key={`${b.a} ${b.b}`}>
          <button type="button" className={`effect pair${sure(b) ? "" : " unsure"}`} onClick={() => setOpen(b)} title={`${label(b)}: ${signed(b.points)} points, ±${b.margin.toFixed(1)}${sure(b) ? "" : ", may be luck"}`}>
            <span className="effectName">{label(b)}</span>
            <span className="effectPlot" style={{ "--far-low": "0%", "--far-high": "100%" } as CSSProperties}>
              <b className={b.points < 0 ? "below" : "above"} style={{ left: at(Math.min(0, b.points)), right: `calc(100% - ${at(Math.max(0, b.points))})` }} />
              <s style={{ left: at(b.points - b.margin), right: `calc(100% - ${at(b.points + b.margin)})` }} />
            </span>
            <span className="effectValue">{signed(b.points)}<small> ±{b.margin.toFixed(1)}</small></span>
          </button>
        </li>
      ))}
    </ul>
  );
  return (
    <>
      <div className="filters">
        {HOW.map(([h, l]) => <button key={h} type="button" className="barButton" aria-pressed={how === h} onClick={() => setHow(h)}>{l}</button>)}
      </div>
      <div className="settings">
        <label>Class<select value={cls} onChange={(e) => setCls(e.target.value)}><option value="">All classes</option>{Object.values(CLASSES).sort((a, b) => a.name.localeCompare(b.name)).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      </div>
      <dl className="figures">
        <div><dt>Games</dt><dd>{SAVED.games.toLocaleString("en")}</dd></div>
        <div><dt>Pairs that are more than luck</dt><dd>{all.filter(sure).length} of {all.length.toLocaleString("en")}</dd></div>
      </dl>
      <div className="panel effects">
        <p className="effectNote">
          {how === "enemy" ? "Points of win chance a class gains by facing the other, on top of how strong both are." : `Points of win chance two classes gain ${how === "same" ? "on one player" : "on two allies"}, on top of what each adds by itself.`}
          {" "}The thin line is the 95% range. Pale pairs may be luck.
        </p>
        {mine ? <><h2 className="pairTitle">{name(cls)} {how === "enemy" ? "against" : "with"}</h2>{list(mine)}</> : <>
          <h2 className="pairTitle">{how === "enemy" ? "Strongest counters" : "Best together"}</h2>
          {list(all.slice(0, TOP))}
          {how !== "enemy" && <><h2 className="pairTitle">Worst together</h2>{list(all.slice(-TOP).reverse())}</>}
        </>}
      </div>
      <p className="lead">Every player starts these games with two classes. To measure the pairs again, for example with new cards, run <code>npm run stats -- --pairs</code>.</p>
      {open && (
        <Sheet title={how === "enemy" ? `${name(open.a)} against ${name(open.b)}` : `${name(open.a)} and ${name(open.b)}`} onClose={() => setOpen(null)}>
          <div className="cardRow"><ClassCard id={open.a} /><ClassCard id={open.b} /></div>
          <p className="lead">{signed(open.points)} ±{open.margin.toFixed(1)} points{how === "enemy" ? ` for ${name(open.a)}` : ""}, seen {open.n.toLocaleString("en")} times.{sure(open) ? "" : " This may be luck."}</p>
        </Sheet>
      )}
    </>
  );
}
