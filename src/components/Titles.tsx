"use client";
import { useMemo } from "react";
import { titles } from "@/lib/titles";
import type { View } from "@/net/table";
import Icon from "./Icon";

/** The title of everybody for how they played, at the end of a game. */
export default function Titles({ view }: { view: View }) {
  const { g, you } = view;
  // Nothing changes any more once the game is over.
  const all = useMemo(() => titles(g), [g]);
  const mine = g.players[you].team;
  return (
    <section className="titles" aria-label="Titles">
      <ul>
        {[...all].sort((a, b) => Number(g.players[a.seat].team !== mine) - Number(g.players[b.seat].team !== mine)).map(({ seat, title, rank, quote, why }) => {
          const p = g.players[seat];
          return (
            <li key={seat} className={`team${p.team} rank${rank}${title.id === "mvp" ? " mvp" : ""}`}>
              <p className="titleWho"><i className="pip" aria-hidden="true" />{p.name}<span className="crowns" role="img" aria-label={`Rank ${rank} of 3`}>{[1, 2, 3].map((n) => <span key={n} className={n <= rank ? "on" : undefined}><Icon name="crown" /></span>)}</span></p>
              <h3>{title.name}</h3>
              <p className="titleQuote">“{quote}”</p>
              {why && <p className="titleWhy">{why}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
