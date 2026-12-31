"use client";
import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { alive } from "@/game/engine";
import type { Player } from "@/game/types";
import { asset } from "@/lib/assets";
import { COLUMNS } from "@/lib/story";
import { useSession } from "@/net/session";
import { useAudio, type Track } from "./audio";
import { useAwake } from "./attention";
import BotMenu from "./BotMenu";
import Board from "./Board";
import Coach from "./Coach";
import Emotes, { EmoteBar } from "./Emotes";
import GameStats, { SaveLog } from "./GameStats";
import Gallery from "./Gallery";
import Icon from "./Icon";
import { Home, LobbyScreen } from "./Menus";
import Rules from "./Rules";
import Standings from "./Standings";
import Sheet from "./Sheet";
import Volume from "./Volume";

/** Only developers need it, so nobody else downloads it. */
const Statistics = dynamic(() => import("./Statistics"), { ssr: false });

export default function App() {
  const net = useSession();
  const { phase, view, lobby, lost, error } = net.state;
  const [page, setPage] = useState<"cards" | "statistics" | null>(null);
  // Developer mode: `npm run dev`, or ?dev behind the address of the published game.
  const [developer, setDeveloper] = useState(process.env.NODE_ENV === "development");
  useEffect(() => { if (new URLSearchParams(window.location.search).has("dev")) setDeveloper(true); }, []);
  const [sheet, setSheet] = useState<"rules" | "log" | "statistics" | "leave" | null>(null);
  useAwake(phase === "game" || phase === "lobby");
  const g = view?.g;
  const last = g && g.phase === "play" && [0, 1].some((t) => g.players.filter((p) => p.team === t && alive(p as unknown as Player)).length === 1);
  const track: Track = phase === "home" ? "title" : !g || g.phase === "setup" || g.phase === "draft" ? "lobby" : last ? "showdown" : (lobby?.code ?? "A").charCodeAt(0) % 2 ? "battle1" : "battle2";
  const { volume, setVolume, play } = useAudio(track);
  const rules = sheet === "rules" && <Rules onClose={() => setSheet(null)} />;

  const sound = <Volume volume={volume} onChange={setVolume} test={() => play("dice")} />;

  if (page === "cards") return <Gallery onBack={() => setPage(null)} sound={sound} />;
  if (page === "statistics") return <Statistics onBack={() => setPage(null)} sound={sound} />;
  if (phase === "home") return <><Home net={net} sound={sound} onCards={() => setPage("cards")} onStatistics={developer ? () => setPage("statistics") : undefined} onRules={() => setSheet("rules")} />{rules}</>;
  return (
    <main className={`app${phase === "game" ? " atTable" : ""}`}>
      <div className="backdrop" style={{ backgroundImage: `url(${asset("/art/scenes/table.webp")})` }} />
      <div className="topBar">
        <button type="button" className="barButton" onClick={() => setSheet("leave")}>Leave</button>
        {lobby?.code && <span className="barText tableCode">{lobby.code}</span>}
        {view?.cup && <span className="barText"><span className="gameWord">Game </span>{view.cup.game}/{view.cup.games}</span>}
        {g && g.phase !== "setup" && <span className="barText">{g.phase === "draft" ? "Drafting" : <span aria-label={`Round ${g.round}`}>R<span className="roundWord">ound </span>{g.round}</span>}</span>}
        {g?.phase === "play" && <span className="barText wide">Class deck {g.classLeft} · Ability deck {g.abilityLeft}</span>}
        <span className="barEnd">
          {g?.phase === "play" && <button type="button" className="barButton statsButton" aria-label="Statistics" onClick={() => setSheet("statistics")}><Icon name="bars" /><span>Statistics</span></button>}
          {g && <button type="button" className="barButton logButton" onClick={() => setSheet("log")}>Log</button>}
          <button type="button" className="barButton" onClick={() => setSheet("rules")}>Rules</button>
          {net.state.host && lobby && phase === "game" && <BotMenu options={lobby.options} onChange={net.options} />}
          {phase === "game" && !net.state.practice && <Emotes net={net} />}
          {sound}
        </span>
      </div>
      {lost && <p className="notice lostBar" role="alert">The connection to the host is lost. Reconnecting; a bot plays for you until then.</p>}
      {phase === "opening" && <p className="lead" role="status">{error ?? "Connecting…"}</p>}
      {phase === "lobby" && <LobbyScreen net={net} />}
      {phase === "game" && view && <Board key={view.cup?.game} net={net} view={view} play={play} />}
      {phase === "game" && <EmoteBar net={net} />}
      {phase === "game" && view && net.state.practice && <Coach view={view} />}
      {rules}
      {sheet === "log" && g && (
        <Sheet title="Log" onClose={() => setSheet(null)} foot={<SaveLog net={net} view={view} />}>
          <ul className="log">{[...g.log].reverse().map((l) => <li key={l.n} className={l.turn ? "turn" : undefined}>{l.text}</li>)}</ul>
        </Sheet>
      )}
      {sheet === "statistics" && view && (
        <Sheet title="Statistics" onClose={() => setSheet(null)}>
          <Standings view={view} />
          <GameStats view={view} />
          <p className="statsNote">{COLUMNS.map((c) => `${c.name}: ${c.about[0].toLowerCase()}${c.about.slice(1)}.`).join(" ")}</p>
        </Sheet>
      )}
      {sheet === "leave" && (
        <Sheet title="Leave the table?" onClose={() => setSheet(null)} foot={<button type="button" className="btnEpic" onClick={() => { setSheet(null); net.leave(); }}>Leave</button>}>
          <p className="lead">{net.state.practice ? "This practice game ends." : net.state.host ? "You are the host: the game ends for everybody." : "A bot takes over your seat."}</p>
        </Sheet>
      )}
    </main>
  );
}
