"use client";
import { useState } from "react";
import { estimate, percent } from "@/game/luck";
import { COLUMNS, LUCK, LUCK_NOTE, signed, saveText, storyName, storyText } from "@/lib/story";
import type { Net } from "@/net/session";
import type { View } from "@/net/table";

/** What everybody did in this game so far. The highest number of each column is lit. */
export default function GameStats({ view }: { view: View }) {
  const { g, you } = view;
  const top = Object.fromEntries(COLUMNS.map((c) => [c.key, Math.max(1, ...g.tally.map((t) => t[c.key]))]));
  return (
    <table className="gameStats">
      <thead><tr><th scope="col">Player</th>{COLUMNS.map((c) => <th key={c.key} scope="col" title={c.about}>{c.name}</th>)}</tr></thead>
      {[g.players[you].team, 1 - g.players[you].team].map((team) => (
        <tbody key={team}>
          {g.players.filter((p) => p.team === team).map((p) => (
            <tr key={p.seat} className={`team${team}`}>
              <th scope="row"><i className="pip" aria-hidden="true" />{p.name}</th>
              {COLUMNS.map((c) => { const n = g.tally[p.seat][c.key]; return <td key={c.key} className={n === top[c.key] ? "top" : undefined}>{n}</td>; })}
            </tr>
          ))}
        </tbody>
      ))}
    </table>
  );
}

/** How lucky everybody's dice were, once the game is over. */
export function GameLuck({ view }: { view: View }) {
  const { g, you } = view;
  const luck = g.tally.map((t) => estimate(t.luck));
  const top = Math.max(...luck.map((l) => l.total ?? 0));
  return (
    <section className="luck" aria-label="Luck">
      <table className="gameStats">
        <thead><tr><th scope="col">Luck</th>{LUCK.map((c) => <th key={c.key} scope="col" title={c.about}>{c.name}</th>)}</tr></thead>
        {[g.players[you].team, 1 - g.players[you].team].map((team) => (
          <tbody key={team}>
            {g.players.filter((p) => p.team === team).map((p) => {
              const l = luck[p.seat], raw = g.tally[p.seat].luck;
              return (
                <tr key={p.seat} className={`team${team}`}>
                  <th scope="row"><i className="pip" aria-hidden="true" />{p.name}</th>
                  <td>{percent(l.attack)}<small>{l.attack === null ? "" : signed(raw.attack)}</small></td>
                  <td>{percent(l.damage)}<small>{l.damage === null ? "" : signed(raw.damage)}</small></td>
                  <td className={l.total === top ? "top" : undefined}>
                    {percent(l.total)}
                    <span className="luckBar" aria-hidden="true">{l.total !== null && <b className={l.total < 0.5 ? "below" : "above"} style={{ left: `${Math.min(l.total, 0.5) * 100}%`, width: `${Math.abs(l.total - 0.5) * 100}%` }} />}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        ))}
      </table>
      <p className="statsNote">{LUCK_NOTE}</p>
    </section>
  );
}

export function SaveLog({ net, view, className = "btnGhost" }: { net: Net; view: View; className?: string }) {
  const [state, setState] = useState<"" | "busy" | "failed">("");
  const save = async () => {
    setState("busy");
    const lines = await net.story();
    if (lines) { const now = new Date(); saveText(storyName(now), storyText(view, lines, now, net.state.lobby?.code)); }
    setState(lines ? "" : "failed");
  };
  return <button type="button" className={className} disabled={state === "busy"} onClick={() => void save()}>{state === "failed" ? "No answer from the host. Try again" : "Download log"}</button>;
}
