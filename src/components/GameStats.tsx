/* eslint-disable @next/next/no-img-element -- static export, no image optimiser */
"use client";
import { useState } from "react";
import { estimate, percent } from "@/game/luck";
import { asset } from "@/lib/assets";
import { COLUMNS, LUCK, LUCK_NOTE, signed, saveText, storyName, storyText, USES_NOTE, usesOf, usesTotal } from "@/lib/story";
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

/** How often every class and ability card did something, by team. Tap one to see its abilities apart. */
export function GameUses({ view }: { view: View }) {
  const { g, you } = view;
  const [open, setOpen] = useState<string | null>(null);
  const times = (n: number) => (n === 1 ? "1 time" : `${n} times`);
  return (
    <section className="uses" aria-label="Abilities used">
      <h3>Abilities used</h3>
      <div className="usesTeams">
        {[g.players[you].team, 1 - g.players[you].team].map((team) => {
          const mine = g.players.filter((p) => p.team === team);
          return (
            <div key={team} className={`team${team}`}>
              <h4><i className="pip" aria-hidden="true" />Team {"AB"[team]}<b>{mine.reduce((n, p) => n + usesTotal(g.tally[p.seat]), 0)}</b></h4>
              {mine.map((p) => {
                const uses = usesOf(g.tally[p.seat]), shown = uses.find((u) => open === `${p.seat}/${u.id}`);
                return (
                  <div key={p.seat} className="usesOne">
                    <p><span>{p.name}</span><b>{usesTotal(g.tally[p.seat])}</b></p>
                    <ul>
                      {uses.map((u) => {
                        const key = `${p.seat}/${u.id}`;
                        return (
                          <li key={u.id}>
                            <button type="button" className={`use${u.total ? "" : " none"}${u.abilities ? "" : " card"}`} aria-expanded={open === key} aria-label={`${u.name}: ${times(u.total)}`} title={u.name} onClick={() => setOpen(open === key ? null : key)}>
                              <img src={asset(`/art/${u.abilities ? "classes" : "cards"}/${u.id}.webp`)} alt="" draggable={false} /><b>{u.total}</b>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                    {shown && (
                      <div className="useMore">
                        <b>{shown.name}</b>
                        {shown.abilities ? shown.abilities.map((a, i) => <p key={i}>{a.text} <em>{a.note?.startsWith("counted") ? a.note : `${times(a.n)}${a.note ? `, ${a.note}` : ""}`}</em></p>) : <p>Played <em>{times(shown.total)}</em></p>}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
      <p className="statsNote">{USES_NOTE} Tap a card for more.</p>
    </section>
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
