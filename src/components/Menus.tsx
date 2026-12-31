"use client";
import { useEffect, useState, type ReactNode } from "react";
import { asset } from "@/lib/assets";
import { cleanCode, type Net } from "@/net/session";
import { CLASS_LIMITS, HAND_LIMITS } from "@/game/engine";
import { LENGTHS } from "@/net/cup";
import { SPEEDS } from "@/net/table";
import { speedName } from "./BotMenu";
import QrCode from "./QrCode";

/** This invitation runs out around 29 January 2027. In Discord, an invitation can also be set to never expire. */
const DISCORD = "https://discord.gg/enDeW4vZG";

export function Home({ net, sound, onCards, onStatistics, onRules }: { net: Net; sound: ReactNode; onCards: () => void; /** Only in developer mode. */ onStatistics?: () => void; onRules: () => void }) {
  const s = net.state;
  const [typed, setTyped] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const name = typed ?? s.name;
  useEffect(() => {
    // An invitation link carries the code.
    const c = cleanCode(new URLSearchParams(window.location.search).get("join") ?? "");
    if (c) setCode(c);
  }, []);
  const named = name.trim().length > 0;
  return (
    <main className="app" style={{ paddingTop: "1.375rem" }}>
      <div className="homeSound">{sound}</div>
      <section className="hero">
        <div className="heroArt" style={{ backgroundImage: `url(${asset("/art/scenes/title.webp")})` }} />
        <div className="heroContent">
          <h1 className="logo">Dicetastic</h1>
          <p className="ribbon"><span>Three against three, six dice each</span></p>
          <form className="menu" onSubmit={(e) => { e.preventDefault(); if (named && code.length === 5) net.join(code, name); }}>
            {s.error && <p className="notice" role="alert">{s.error}</p>}
            <label>Your name<input className="field" value={name} maxLength={16} autoComplete="nickname" onChange={(e) => setTyped(e.target.value)} /></label>
            <div className="menuRow">
              <button type="button" className="btnEpic" disabled={!named} onClick={() => net.host(name)}>Host<small>Get a code</small></button>
              <span className="joinBox">
                <input className="field codeField" placeholder="Code" aria-label="Code of the table" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} onChange={(e) => setCode(cleanCode(e.target.value))} />
                <button type="submit" className="btnEpic blue" style={{ minWidth: "7.5rem" }} disabled={!named || code.length !== 5}>Join<small>With a code</small></button>
              </span>
            </div>
            <div className="menuRow" style={{ gap: "0.875rem" }}>
              {s.saved && <button type="button" className="btnGhost" disabled={!named} onClick={() => net.resume(name)}>Continue hosting {s.saved.code}</button>}
              {s.last && !s.saved && <button type="button" className="btnGhost" disabled={!named} onClick={() => net.join(s.last!, name)}>Return to {s.last}</button>}
              <button type="button" className="btnGhost" onClick={onCards}>View the cards</button>
              <button type="button" className="btnGhost" onClick={onRules}>Rules</button>
              <a className="btnGhost" href={DISCORD} target="_blank" rel="noopener noreferrer">Discord</a>
              {onStatistics && <button type="button" className="btnGhost" onClick={onStatistics}>Statistics</button>}
            </div>
          </form>
        </div>
      </section>
    </main>
  );
}

const REACT = [[5, "5 seconds"], [10, "10 seconds"], [20, "20 seconds"], [0, "No limit"]] as const;
const THINK = [[45, "45 seconds"], [90, "90 seconds"], [180, "3 minutes"], [0, "No limit"]] as const;

export function LobbyScreen({ net }: { net: Net }) {
  const { lobby, host } = net.state;
  const [copied, setCopied] = useState(false);
  if (!lobby) return null;
  const bots = lobby.seats.filter((s) => s.kind === "open").length;
  const link = `${window.location.origin}${window.location.pathname}?join=${lobby.code}`;
  const copy = async () => {
    try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { window.prompt("Copy this link", link); }
  };
  return (
    <section className="lobby">
      <div className="invite">
        <div>
          <p className="eyebrow">Code</p>
          <p className="bigCode goldText">{lobby.code}</p>
          <button type="button" className="btnGhost" onClick={copy}>{copied ? "Link copied" : "Copy invitation link"}</button>
        </div>
        {host && <figure><QrCode text={link} label={`QR code to join table ${lobby.code}`} /><figcaption>Scan with a phone to join</figcaption></figure>}
      </div>
      <div className="teams">
        {[0, 1].map((team) => (
          <div key={team} className={`panel teamBox team${team}`}>
            <h3>Team {"AB"[team]}</h3>
            <ul className="chairs">
              {lobby.seats.map((s, i) => i % 2 === team && (
                <li key={i}>
                  {s.kind === "open" ? <button type="button" className="chair" onClick={() => net.seat(i)}>Sit here<small>otherwise a bot</small></button>
                    : <span className={`chair${i === lobby.you ? " me" : ""}`}>{s.name}<small>{i === lobby.you ? "you" : ""}</small></span>}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      {lobby.options.games > 1 && <p className="lead" style={{ margin: 0 }}>Tournament of {lobby.options.games} games. These are the teams of the first game; after that they are mixed every time. Everybody on the winning team gets the health their team has left as points. The most points at the end win.</p>}
      {host ? (
        <>
          <div className="settings">
            <label>Play<select value={lobby.options.games} onChange={(e) => net.options({ ...lobby.options, games: Number(e.target.value) })}><option value={1}>1 game</option>{LENGTHS.map((n) => <option key={n} value={n}>Tournament of {n} games</option>)}</select></label>
            <label>Class-limit<select value={lobby.options.classes} onChange={(e) => net.options({ ...lobby.options, classes: Number(e.target.value) })}>{CLASS_LIMITS.map((n) => <option key={n} value={n}>{n} classes</option>)}</select></label>
            <label>Hand-limit<select value={lobby.options.hand} onChange={(e) => net.options({ ...lobby.options, hand: Number(e.target.value) })}>{HAND_LIMITS.map((n) => <option key={n} value={n}>{n ? `${n} cards` : "Unlimited"}</option>)}</select></label>
            <label>Time to respond<select value={lobby.options.react} onChange={(e) => net.options({ ...lobby.options, react: Number(e.target.value) })}>{REACT.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label>Time to decide<select value={lobby.options.think} onChange={(e) => net.options({ ...lobby.options, think: Number(e.target.value) })}>{THINK.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></label>
            <label>Bot speed<select value={lobby.options.speed} onChange={(e) => net.options({ ...lobby.options, speed: Number(e.target.value) })}>{SPEEDS.map((n) => <option key={n} value={n}>{speedName(n)}</option>)}</select></label>
          </div>
          <button type="button" className="btnEpic" onClick={net.start}>Start<small>{bots ? `${bots} ${bots === 1 ? "bot joins" : "bots join"}` : "The table is full"}</small></button>
          <p className="lead" style={{ margin: 0 }}>The game runs in your browser. Keep this tab open while you play.</p>
        </>
      ) : <p className="lead">Class-limit {lobby.options.classes}, hand-limit {lobby.options.hand || "unlimited"}. Waiting for the host to start.</p>}
    </section>
  );
}
