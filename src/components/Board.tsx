"use client";
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type Dispatch, type ReactNode, type SetStateAction } from "react";
import { ABILITIES, CLASSES } from "@/game/cards";
import { attackDice, damageAct, warlockCost } from "@/game/bot";
import { alive as living, classLimit, dieDamage, foresee, foreseeRoll, freeIdx, handLimit, isMatch, mainTarget, minSetAside, normalHand, playable, scoreBonus, sergeantMatters, validAct } from "@/game/engine";
import { EMOTES } from "@/net/session";
import { useAlert, useKeys } from "./attention";
import type { AskData, Answer, ClassInst, Game, Play, Player } from "@/game/types";
import Standings, { champion, NextTeams } from "./Standings";
import type { Net } from "@/net/session";
import { AUTO_DEFAULT, type PlayerView, type View } from "@/net/table";
import type { Line, Sound } from "./audio";
import { AbilityCard, AbilityToken, ClassCard, ClassToken, gains } from "./Cards";
import DieFace from "./Dice";
import Titles from "./Titles";
import GameStats, { GameLuck, GameUses, SaveLog } from "./GameStats";
import Icon from "./Icon";
import Sheet from "./Sheet";

type Zoom = { cls: string; uid?: number } | { ability: string; copy?: number };
type Send = (a: Omit<Answer, "seat">) => void;
/** Cards that wait for their moment; all others can be played whenever nothing is half resolved. */
const TIMED = new Set(["shield", "heal", "luck", "assist", "bless", "curse", "critical-hit", "dagger", "supercharged", "steal", "backstab"]);
const alive = (p: PlayerView) => living(p as unknown as Player);

function Clock({ left, at }: { left: number | null; at: number }) {
  const [now, setNow] = useState(at);
  useEffect(() => {
    setNow(Date.now());
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, [at]);
  if (left === null) return null;
  const s = Math.max(0, Math.ceil((left - (now - at)) / 1000));
  return <span className={`clock${s <= 5 ? " hurry" : ""}`} aria-label={`${s} seconds left`}>{s}</span>;
}

function Floats({ g, seat, from }: { g: View["g"]; seat: number; from: number }) {
  return <span className="floats" aria-hidden="true">{g.fx.filter((f) => f.seat === seat && f.n > from).slice(-5).map((f, i) => <span key={f.n} className={`float ${f.kind}`} style={{ top: `${(i * 26 - 20) / 16}rem`, left: `${(((f.n * 17) % 60) - 30) / 16}rem` }}>{f.text}</span>)}</span>;
}

/** Plays a sound for everything that changed since the last view. */
function useSounds(view: View, play: (n: Sound | Line, folder?: "sfx" | "voice") => void) {
  const old = useRef<View | null>(null);
  useEffect(() => {
    const a = old.current, g = view.g;
    old.current = view;
    if (!a) return;
    const fx = g.fx.filter((f) => f.n > (a.g.fx.at(-1)?.n ?? 0));
    if (g.roll && (g.roll.throws !== a.g.roll?.throws || g.roll.kind !== a.g.roll.kind)) play("dice");
    if (g.shown && g.shown.n !== a.g.shown?.n) play("card");
    if (fx.some((f) => f.kind === "hurt")) play(fx.some((f) => f.kind === "hurt" && f.seat === view.you) ? "hurt" : "hit");
    else if (fx.some((f) => f.kind === "heal")) play("heal");
    else if (fx.some((f) => f.kind === "block")) play("block");
    if (g.phase === "over" && a.g.phase !== "over") play(g.winner === "draw" ? "draw" : g.winner === g.players[view.you].team ? "victory" : "defeat", "voice");
    else if (g.round === 1 && a.g.round === 0) play("fight", "voice");
    else if (fx.some((f) => f.text === "Rollover!")) play("rollover", "voice");
    else if (g.roll?.kind === "damage" && g.roll.tn > 6 && a.g.roll?.kind !== "damage") play("overcharge", "voice");
    else if (g.phase === "play" && g.turn === view.you && a.g.turn !== view.you && alive(g.players[view.you])) play("your-turn", "voice");
  }, [view, play]);
}

export default function Board({ net, view, play }: { net: Net; view: View; play: (n: Sound | Line, folder?: "sfx" | "voice") => void }) {
  const { g, you, ask } = view;
  // Other hands are hidden, but how many cards they hold is not: Steal depends on it.
  const game = { ...g, players: g.players.map((p) => ({ ...p, hand: p.hand ?? Array(p.cards).fill(null) })) } as unknown as Game;
  const me = g.players[you];
  const [first] = useState({ fx: g.fx.at(-1)?.n ?? 0, shown: g.shown?.n ?? 0 });
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const [dice, setDice] = useState<number[]>([]);
  const [picks, setPicks] = useState<string[]>([]);
  const [card, setCard] = useState<number | null>(null);
  /** A card that Sergeant allows to be played as somebody else, and whether to do so was already answered. */
  const [sergeant, setSergeant] = useState<{ uid: number; yes: boolean } | null>(null);
  /** What to do with the suggested dice. */
  const [tip, setTip] = useState<string | null>(null);
  /** Passing on everything until the next turn; `left` once the turn it was chosen in is over. */
  const [skip, setSkip] = useState<{ left: boolean } | null>(null);
  const [aside, setAside] = useState(false);
  const [look, setLook] = useState<number | null>(null);
  useSounds(view, play);

  // A new question or a new throw: forget what was selected for the last one.
  const moment = `${ask?.id}/${g.roll?.kind}/${g.roll?.throws}`;
  const [seen, setSeen] = useState(moment);
  if (seen !== moment) { setSeen(moment); setDice([]); setPicks([]); setAside(false); setTip(null); }

  if (skip && !skip.left && g.turn !== you) setSkip({ left: true });
  if (skip && (g.phase !== "play" || (skip.left && g.turn === you))) setSkip(null);
  // It still asks when this would kill you.
  const deadly = !!g.hit && g.hit.to === you && g.hit.amount >= me.hp;
  const passing = !!skip && ask?.kind === "window" && !deadly;
  const { answer } = net, group = ask?.group, id = ask?.id;
  useEffect(() => { if (passing && group !== undefined) answer(group, { pass: true }); }, [passing, group, id, answer]);
  useAlert(view, passing);
  useKeys();

  const send: Send = (a) => { if (ask) net.answer(ask.group, a); };
  const now = view.plays.length ? view.plays : ask?.plays ?? [];
  const soon = g.phase === "play" ? playable(game, you, true).filter((p) => !TIMED.has(p.id) && !now.some((n) => n.uid === p.uid)) : [];
  const canPlay = (uid: number) => now.find((p) => p.uid === uid) ?? soon.find((p) => p.uid === uid);
  const playIt = (p: Play, as?: number) => {
    if (as === undefined && sergeantMatters(game, p)) return setSergeant({ uid: p.uid, yes: false });
    const a = { play: { uid: p.uid, as: as ?? you } };
    if (ask && now.includes(p)) send(a); else net.interrupt(a);
    setCard(null);
    setSergeant(null);
  };
  const asked = sergeant && canPlay(sergeant.uid);
  const others = asked ? asked.as.filter((s) => s !== you) : [];

  if (g.phase === "draft") return <Draft view={view} at={net.state.at} send={send} />;

  const pickSeats = ask?.kind === "pick" ? ask.options.filter((o) => o.seat !== undefined) : [];
  const target = g.phase === "play" && g.round > 0 && alive(g.players[g.turn]) ? mainTarget(game, g.turn) : null;
  // Whoever you point at or tap shows their main target. The dead have none.
  const aims = look !== null && g.phase === "play" && alive(g.players[look]) ? mainTarget(game, look) ?? undefined : undefined;
  const seatProps = (seat: number) => ({
    view, seat, first: first.fx, aimed: target === seat, onZoom: setZoom, aims: look === seat ? aims : undefined, onLook: setLook, emote: net.state.emotes.find((x) => x.seat === seat),
    pick: pickSeats.find((o) => o.seat === seat) ? () => send({ pick: [String(seat)] }) : undefined,
  });
  const cardPick = ask?.kind === "pick" && ask.options.some((o) => o.cls || o.ability) ? ask : null;
  const freeDice = g.roll ? freeIdx(g.roll) : [];
  const diePick = ask?.kind === "pick" && ask.options.some((o) => o.die !== undefined) ? ask : null;
  const choosing = !!diePick || (ask?.kind === "act" && ask.acts.some((a) => a.max > 0));
  /** In a damage roll without other things to do, only dice that match can be chosen. */
  const canChoose = (i: number) => choosing && freeDice.includes(i) && (!!diePick || !!ask?.acts.some((a) => a.max > 0 && (a.id !== "go" || validAct(game, "go", [i]))));
  /** Selects the dice a bot would choose. */
  const suggest = !view.suggest || !ask || ask.kind !== "act" || !g.roll || g.roll.seat !== you ? undefined : () => {
    if (g.roll!.kind === "attack") {
      const may = ask.acts.some((a) => a.id === "warlock"), best = attackDice(game, you, may), again = may && best.reroll.gain > warlockCost(game, you);
      setDice(again ? best.reroll.dice : best.dice);
      return setTip(again ? "Warlock" : `Set aside ${best.dice.length}`);
    }
    const go = ask.acts.find((a) => a.id === "go"), best = damageAct(game, you, ask.acts, ask.acts.some((a) => a.id === "on") || go?.label === "Roll on");
    const d = best.dice.length || best.act !== "go" ? best.dice : freeDice.filter((i) => isMatch(game, g.roll!, g.roll!.dice[i].v));
    setDice(d);
    setTip(best.act === "go" && d.length ? `Set aside ${d.length}` : ask.acts.find((a) => a.id === best.act)?.label ?? null);
  };
  const zoomed = zoom && "cls" in zoom && zoom.uid !== undefined ? g.players.flatMap((p) => p.classes).find((c) => c.uid === zoom.uid) : undefined;

  return (
    <div className={`board${g.phase === "over" ? " over" : ""}`}>
      {look !== null && aims !== undefined && <Aim from={look} to={aims} />}
      {[1, 2, 3, 4, 5].map((i) => <Seat key={i} area={`s${i}`} {...seatProps((you + i) % 6)} />)}
      <div className="tray" aria-live="polite">
        {g.phase === "over" ? <Result view={view} net={net} /> : (
          <>
            {g.phase === "setup" && <Starter view={view} />}
            {g.roll && (
              <div className="rollPart">
                <h3>{g.players[g.roll.seat].name}{"’"}s {g.roll.kind} roll</h3>
                <div className="diceRow">
                  {g.roll.dice.map((d, i) => (
                    <DieFace key={i} die={d} index={i} throws={g.roll!.throws} selected={dice.includes(i)} hit={d.hit || (g.roll!.kind === "damage" && !d.held && g.roll!.throws > 0 && isMatch(game, g.roll!, d.v))}
                      onClick={canChoose(i) ? () => setDice(dice.includes(i) ? dice.filter((x) => x !== i) : [...dice, i]) : undefined} />
                  ))}
                </div>
                <Sum view={view} game={game} dice={ask?.kind === "act" ? dice : []} />
              </div>
            )}
            <div className="askPart">
            {asked && others.length ? (
              <>
                <h3>{sergeant.yes ? `Who plays ${ABILITIES[asked.id].name}?` : "Use Sergeant’s ability?"}</h3>
                <p className="trayNote">{sergeant.yes ? "The card works as if this player played it. You still make the choices." : asked.as.includes(you) ? `Play ${ABILITIES[asked.id].name} as if another player played it.` : `Right now you can only play ${ABILITIES[asked.id].name} as if another player played it.`}</p>
                <div className="actRow">
                  {sergeant.yes ? others.map((s) => <button key={s} type="button" className="btnGhost" onClick={() => playIt(asked, s)}>{g.players[s].name}</button>) : (
                    <>
                      <button type="button" className="btnGhost" onClick={() => setSergeant({ uid: asked.uid, yes: true })}>Yes</button>
                      {asked.as.includes(you) && <button type="button" className="btnEpic" onClick={() => playIt(asked, you)}>No, play it normally</button>}
                    </>
                  )}
                  <button type="button" className="btnGhost" onClick={() => setSergeant(null)}>Cancel</button>
                </div>
              </>
            ) : ask && !passing ? <Question view={view} game={game} ask={ask} dice={dice} suggest={suggest} tip={tip} skip={() => setSkip({ left: g.turn !== you })} send={send} at={net.state.at} cardPick={!!cardPick} onCards={() => setAside(false)} /> 
              : <Waiting view={view} />}
            {skip && <p className="trayNote">Passing until your turn. <button type="button" className="linkButton" onClick={() => setSkip(null)}>Stop</button></p>}
            </div>
            <p className="trayTail">{g.log.filter((l) => !l.turn).at(-1)?.text}</p>
          </>
        )}
      </div>

      <div className="mySide">
        <div className="mine">
          <section className="cardPanel" aria-label="Your classes">
          <h3>Your classes <small>{me.classes.length}</small></h3>
          <div className={`party${me.classes.length > 3 ? " many" : ""}`} style={{ "--n": me.classes.length } as CSSProperties}>
            {me.classes.map((c) => (
              <div className="slot" key={c.uid}>
                <ClassCard id={c.id} inst={c} className={`small${g.classesOn ? "" : " off"}`} onClick={() => setZoom({ cls: c.id, uid: c.uid })} under={gains(c) ? <span className="price">{gains(c)}</span> : undefined} />
              </div>
            ))}
          </div>
          </section>
          <section className="cardPanel" aria-label="Your ability cards">
          <h3>Your ability cards <small>{me.hand?.length ?? 0}</small></h3>
          <div className={`hand${(me.hand?.length ?? 0) > 2 ? " many" : ""}`} style={{ "--n": me.hand?.length ?? 0 } as CSSProperties}>
            {!me.hand?.length && <p className="emptyHand">No ability cards</p>}
            {me.hand?.map((c) => {
              const p = canPlay(c.uid);
              return (
                <div className="slot" key={c.uid}>
                  <AbilityCard id={c.id} copy={c.copy} className={`small${now.some((x) => x.uid === c.uid) ? " ready" : ""}`} pressed={card === c.uid && !!p} onClick={() => (p ? setCard(card === c.uid ? null : c.uid) : setZoom({ ability: c.id, copy: c.copy }))} />
                  {card === c.uid && p && <button type="button" className="btnEpic playIt" onClick={() => playIt(p)}>Play</button>}
                </div>
              );
            })}
          </div>
          </section>
        </div>
        <Seat area="" mine {...seatProps(you)} />
      </div>
      <LogPanel net={net} view={view} />

      {cardPick && !aside && !others.length && <Picker plays={ask?.plays ?? []} onPlay={playIt} ask={cardPick} picks={picks} setPicks={setPicks} send={send} clock={<Clock left={view.left} at={net.state.at} />} onAside={() => setAside(true)} />}
      {g.shown && g.shown.n > first.shown && (
        <div className="shown" key={g.shown.n}>
          <p>{g.players[g.shown.seat].name}{g.shown.as !== undefined && ` as ${g.players[g.shown.as].name}`}</p>
          <AbilityCard id={g.shown.ability} copy={g.shown.copy} />
        </div>
      )}
      {zoom && (
        <Sheet title={"cls" in zoom ? CLASSES[zoom.cls].name : ABILITIES[zoom.ability].name} onClose={() => setZoom(null)}>
          <div className="zoom">
            {"cls" in zoom ? <ClassCard id={zoom.cls} inst={zoomed} /> : <AbilityCard id={zoom.ability} copy={zoom.copy} />}
            {zoomed && <ClassNotes c={zoomed} view={view} net={net} />}
          </div>
        </Sheet>
      )}
    </div>
  );
}

/** The newest line is at the bottom; it follows along unless you scroll up to read back. */
function LogPanel({ net, view }: { net: Net; view: View }) {
  const { log } = view.g;
  const list = useRef<HTMLUListElement>(null);
  const follow = useRef(true);
  const last = log.at(-1)?.n;
  useEffect(() => { if (follow.current && list.current) list.current.scrollTop = list.current.scrollHeight; }, [last]);
  useEffect(() => {
    const ul = list.current!;
    // Everything grows with the window, so the newest line would slide out of sight.
    const seen = new ResizeObserver(() => { if (follow.current) ul.scrollTop = ul.scrollHeight; });
    seen.observe(ul);
    return () => seen.disconnect();
  }, []);
  return (
    <section className="logPanel" aria-label="Log">
      <h3>Log <SaveLog net={net} view={view} className="barButton" /></h3>
      <ul ref={list} className="log" tabIndex={0} onScroll={(e) => { const t = e.currentTarget; follow.current = t.scrollHeight - t.scrollTop - t.clientHeight < 24; }}>
        {log.map((l) => <li key={l.n} className={l.turn ? "turn" : undefined}>{l.text}</li>)}
      </ul>
    </section>
  );
}

function ClassNotes({ c, view, net }: { c: ClassInst; view: View; net: Net }) {
  const { g, you } = view;
  const mine = g.players[you].classes;
  const i = mine.findIndex((x) => x.uid === c.uid);
  const move = (by: number) => {
    const order = mine.map((x) => x.uid);
    [order[i], order[i + by]] = [order[i + by], order[i]];
    net.interrupt({ order });
  };
  const until = c.shared && { discard: "until Druid is discarded or changes hands", turn: `until the start of ${g.players[c.shared.by]?.name}’s next turn`, card: `until ${g.players[c.shared.by]?.name} plays another ability card` }[c.shared.until];
  return (
    <>
      {until && <p className="lead" style={{ margin: 0 }}>Shared {until}, or until the original card is discarded.</p>}
      {!!c.perm && <p className="lead" style={{ margin: 0 }}>Permanent +{c.perm} to attack-score{c.permHeal ? ` and +${c.permHeal} to Healing` : ""}.</p>}
      {!!c.bank && <p className="lead" style={{ margin: 0 }}>+{c.bank} to attack-score for the next attack.</p>}
      {i >= 0 && AUTO_DEFAULT.includes(c.id) && (
        <label><input type="checkbox" checked={view.auto.includes(c.id)} onChange={(e) => net.auto(c.id, e.target.checked)} /> Always use this Active without asking</label>
      )}
      {i >= 0 && mine.length > 1 && g.turn === you && (
        <div className="actRow">
          <button type="button" className="btnGhost" disabled={i === 0} onClick={() => move(-1)}>Move left</button>
          <button type="button" className="btnGhost" disabled={i === mine.length - 1} onClick={() => move(1)}>Move right</button>
        </div>
      )}
    </>
  );
}

/** An arrow from a player to their main target, drawn over the table. */
function Aim({ from, to }: { from: number; to: number }) {
  const svg = useRef<SVGSVGElement>(null);
  const [line, setLine] = useState<{ d: string; tip: string } | null>(null);
  useLayoutEffect(() => {
    const board = svg.current!.parentElement!;
    const draw = () => {
      const o = board.getBoundingClientRect();
      // The arrow grows with everything else in a large window.
      const u = parseFloat(getComputedStyle(document.documentElement).fontSize) / 16;
      const box = (seat: number) => { const r = board.querySelector(`[data-seat="${seat}"]`)!.getBoundingClientRect(); return { x: r.left - o.left + r.width / 2, y: r.top - o.top + r.height / 2, w: r.width / 2, h: r.height / 2 }; };
      const a = box(from), b = box(to), dx = a.x - b.x, dy = a.y - b.y, far = Math.hypot(dx, dy) || 1;
      const [ux, uy] = [dx / far, dy / far];
      // The tip is a little inside the edge of the target.
      const edge = Math.max(0, Math.min(b.w / Math.abs(ux || 1e-6), b.h / Math.abs(uy || 1e-6)) - 30 * u);
      const x = b.x + ux * edge, y = b.y + uy * edge, bx = x + ux * 26 * u, by = y + uy * 26 * u;
      setLine({ d: `M${a.x} ${a.y}L${bx} ${by}`, tip: `M${x} ${y}L${bx - uy * 15 * u} ${by + ux * 15 * u}L${bx + uy * 15 * u} ${by - ux * 15 * u}Z` });
    };
    draw();
    const seen = new ResizeObserver(draw);
    seen.observe(board);
    return () => seen.disconnect();
  }, [from, to]);
  return <svg ref={svg} className="aim" aria-hidden="true">{line && <><path className="aimLine" d={line.d} /><path d={line.tip} /></>}</svg>;
}

function Seat({ view, seat, area, mine, first, aimed, aims, emote, pick, onZoom, onLook }: { view: View; seat: number; area: string; mine?: boolean; first: number; aimed: boolean; aims?: number; emote?: { n: number; e: number }; pick?: () => void; onZoom: (z: Zoom) => void; onLook: Dispatch<SetStateAction<number | null>> }) {
  const { g } = view;
  const p = g.players[seat], s = view.seats[seat];
  const game = g as unknown as Game;
  const dead = g.phase !== "setup" && !alive(p);
  const limit = g.phase === "play" ? classLimit(game, seat) : g.classMax;
  const most = normalHand(g), hand = g.phase === "play" ? handLimit(game) : most;
  return (
    <div className={`seat team${p.team}${mine ? " me" : ""}${g.turn === seat && g.phase === "play" ? " now" : ""}${aimed ? " aimed" : ""}${dead ? " dead" : ""}`} style={area ? { gridArea: area } : undefined} data-seat={seat}
      onPointerEnter={(e) => { if (e.pointerType === "mouse") onLook(seat); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") onLook(null); }}
      onPointerUp={(e) => { if (e.pointerType !== "mouse" && !(e.target as Element).closest("button")) onLook((x) => (x === seat ? null : seat)); }}
      onFocus={(e) => { if (e.target.matches(":focus-visible")) onLook(seat); }} onBlur={() => onLook(null)}>
      {pick && <button type="button" className="seatPick" onClick={pick} aria-label={`Choose ${p.name}`} />}
      <div className="seatHead">
        <i className="pip" aria-hidden="true" /><b>{p.name}</b>
        <small>{mine ? `Team ${"AB"[p.team]}` : s.kind === "bot" ? <span className="botMark"><i>bot</i><Icon name="bot" label="bot" /></span> : s.online ? "" : "bot fills in"}</small>
        {!mine && <span className="count" title={`${p.cards} ability cards`}><Icon name="cards" label="Ability cards" />{p.cards}</span>}
      </div>
      {g.phase !== "setup" && <span className="hpBar"><span style={{ width: `${(100 * p.hp) / Math.max(1, p.max)}%` }} /><b>{p.hp} / {p.max}</b></span>}
      {!mine && <div className="tokens">{p.classes.map((c) => <ClassToken key={c.uid} inst={c} disabled={!g.classesOn && g.phase === "play"} onClick={() => onZoom({ cls: c.id, uid: c.uid })} />)}{p.front.map((c) => <AbilityToken key={c.uid} id={c.id} onClick={() => onZoom({ ability: c.id, copy: c.copy })} />)}</div>}
      <div className="badges">
        {dead && <span className="chip cGone"><Icon name="skull" />Dead</span>}
        {aimed && <span className="chip cRage"><Icon name="sword" />Target</span>}
        {aims !== undefined && <span className="chip cRage aims"><Icon name="sword" />{"→ "}{g.players[aims].name}</span>}
        {(limit !== g.classMax || (mine && g.phase === "play")) && <span className={`chip limit${limit !== g.classMax ? " overruled" : ""}`} title={limit !== g.classMax ? `Normally ${g.classMax}` : undefined}>Class<i>-limit</i> {limit}</span>}
        {(hand !== most || (mine && g.phase === "play" && hand < Infinity)) && <span className={`chip limit${hand !== most ? " overruled" : ""}`} title={hand !== most ? `Normally ${g.handMax || "unlimited"}` : undefined}>Hand<i>-limit</i> {hand}</span>}
        {mine && p.front.map((c) => <AbilityToken key={c.uid} id={c.id} onClick={() => onZoom({ ability: c.id, copy: c.copy })} />)}
      </div>
      <Floats g={g} seat={seat} from={first} />
      {emote && <span className="emote" key={emote.n} role="img" aria-label={`${p.name}: ${EMOTES[emote.e][1]}`}>{EMOTES[emote.e][0]}</span>}
    </div>
  );
}

/** What the dice add up to so far. */
function Sum({ view, game, dice }: { view: View; game: Game; dice: number[] }) {
  const r = view.g.roll!;
  if (r.kind === "attack") {
    const bonus = scoreBonus(game, r.seat);
    const n = bonus.reduce((a, b) => a + b.n, 0);
    const sum = r.sum + dice.reduce((a, i) => a + r.dice[i].v, 0);
    if (r.score !== undefined) return <p className="sum"><span>Attack-score <b>{r.score}</b></span></p>;
    return (
      <p className="sum">
        <span>Set aside <b>{sum}</b></span>
        {!!n && <small title={bonus.map((b) => `${b.from} ${b.n > 0 ? "+" : ""}${b.n}`).join(", ")}>{n > 0 ? "+" : "−"}{Math.abs(n)} from {bonus.map((b) => b.from).join(", ")} = {sum + n}</small>}
      </p>
    );
  }
  // What the target would lose if nobody responds.
  const hit = foreseeRoll(game);
  const ones = r.tn !== 1 && isMatch(game, r, 1) ? dieDamage(game, r, 1) : 0;
  return (
    <p className="sum">
      <span>Target<i> number</i> <b>{r.tn}</b></span>
      <span>Damage <b>{r.total ?? Math.max(0, r.sum + r.perDie * r.count) * r.times}</b></span>
      {hit && <span className="foreseen" title="What the target loses if nobody responds">{view.g.players[hit.to].name} <b>−{hit.lost}</b>{hit.dies && <Icon name="skull" label="dies" />}</span>}
      {r.tn > 6 ? <small>6{"’"}s count as {r.tn}{ones > 0 && `, 1’s as ${ones}`}</small> : ones > 0 && <small>1{"’"}s count as {ones}</small>}
      {r.rollovers > 0 && <small>Rollover ×{r.rollovers}</small>}
    </p>
  );
}

function Question({ view, game, ask, dice, suggest, tip, skip, send, at, cardPick, onCards }: { view: View; game: Game; ask: AskData; dice: number[]; suggest?: () => void; tip: string | null; skip: () => void; send: Send; at: number; cardPick: boolean; onCards: () => void }) {
  const { g } = view;
  const clock = <Clock left={view.left} at={at} />;
  if (cardPick) return <div className="actRow"><button type="button" className="btnEpic" onClick={onCards}>Back to your choice</button>{clock}</div>;
  if (ask.kind === "window") return (
    <>
      <h3>{ask.title}</h3>
      <p className="trayNote">{ask.plays.length ? "You may respond: the cards you can play now are lit." : "You may respond."} {clock}</p>
      <div className="actRow">
        {ask.acts.map((a) => <button key={a.id} type="button" className="btnGhost" onClick={() => send({ act: a.id })}>{a.label}</button>)}
        <button type="button" className="btnEpic blue" data-key="Space" onClick={() => send({ pass: true })}>Pass</button>
        <button type="button" className="btnGhost" data-key="W" onClick={skip}>Pass until my turn</button>
      </div>
    </>
  );
  if (ask.kind === "act") return (
    <>
      {!g.roll && <h3>{ask.title}</h3>}
      <p className="trayNote">{g.roll?.kind === "attack" && freeIdx(g.roll).length ? `Set aside at least ${minSetAside(game, view.you, freeIdx(g.roll).length)}.` : ask.text} {clock}</p>
      <div className="actRow">
        {ask.acts.map((a) => {
          const n = a.max === 0 ? [] : dice;
          const ok = n.length >= a.min && n.length <= a.max && (!n.length || validAct(game, a.id, n));
          return <button key={a.id} type="button" className={a.main ? "btnEpic" : "btnGhost"} data-key={a.main || a.id === "go" ? "Space" : undefined} title={a.hint} disabled={!ok} onClick={() => send({ act: a.id, dice: n })}>{a.id === "go" && n.length ? `Set aside ${n.length}` : a.label}{a.id === "set" && dice.length ? ` ${dice.length}` : ""}</button>;
        })}
        {suggest && <button type="button" className="btnGhost" data-key="S" onClick={suggest}>Suggest</button>}
      </div>
      {suggest && tip && <p className="trayNote">Suggested: {tip.split(":")[0]}.</p>}
      {ask.acts.some((a) => a.hint) && <p className="trayNote">{ask.acts.filter((a) => a.hint).map((a) => `${a.label.split(":")[0]}: ${a.hint}`).join(" ")}</p>}
    </>
  );
  const die = ask.options.some((o) => o.die !== undefined);
  /** What the damage would do to this player. */
  const cost = (seat?: number) => {
    if (!ask.harm || seat === undefined) return null;
    const { lost, dies } = foresee(game, ask.harm.from, seat, ask.harm.base);
    return <small className="cost"> −{lost}{dies && <Icon name="skull" label="dies" />}</small>;
  };
  return (
    <>
      <h3>{ask.title} {clock}</h3>
      <div className="actRow" data-choices={die ? undefined : true}>
        {die ? <button type="button" className="btnEpic" data-key="Space" disabled={dice.length < ask.min || dice.length > ask.max} onClick={() => send({ pick: dice.map(String) })}>Confirm</button>
          : ask.options.map((o) => <button key={o.id} type="button" className="btnGhost" onClick={() => send({ pick: [o.id] })}>{o.label}{o.seat === view.you ? " (you)" : ""}{cost(o.seat)}</button>)}
        {ask.min === 0 && <button type="button" className="btnGhost" data-key="Q" onClick={() => send({ pick: [] })}>No</button>}
      </div>
    </>
  );
}

function Waiting({ view }: { view: View }) {
  const names = view.waiting.map((s) => view.g.players[s].name);
  return <p className="trayNote" role="status">{view.responding ? "Others may respond…" : names.length ? `${names.join(", ")} is deciding…` : " "}</p>;
}

function Picker({ ask, plays, onPlay, picks, setPicks, send, clock, onAside }: { ask: AskData; plays: Play[]; onPlay: (p: Play) => void; picks: string[]; setPicks: (p: string[]) => void; send: Send; clock: ReactNode; onAside: () => void }) {
  const many = ask.max > 1;
  const choose = (id: string) => (many ? setPicks(picks.includes(id) ? picks.filter((x) => x !== id) : [...picks, id]) : send({ pick: [id] }));
  return (
    <div className="picker" role="dialog" aria-label={ask.title}>
      <div className="panel">
        <h3>{ask.title} {clock}</h3>
        <div className="cardRow">
          {ask.options.map((o) => {
            // Over the hand-limit: a card can still be played instead of discarded.
            if (ask.safe && o.ability) {
              const p = plays.find((x) => String(x.uid) === o.id);
              return (
                <div key={o.id} className="keepOrPlay">
                  <AbilityCard id={o.ability} />
                  <div className="actRow">
                    {p && <button type="button" className="btnEpic" onClick={() => onPlay(p)}>Play</button>}
                    <button type="button" className="btnGhost" onClick={() => choose(o.id)}>Discard</button>
                  </div>
                </div>
              );
            }
            const extra = {
              onClick: () => choose(o.id), pressed: picks.includes(o.id),
              under: <>{o.note && <span className="price">{o.note}</span>}{many && picks.includes(o.id) && <span className="order">{picks.indexOf(o.id) + 1}</span>}</>,
            };
            return o.cls ? <ClassCard key={o.id} id={o.cls} {...extra} /> : <AbilityCard key={o.id} id={o.ability!} {...extra} />;
          })}
        </div>
        <div className="actRow">
          {many && <button type="button" className="btnEpic" data-key="Space" disabled={picks.length < ask.min || picks.length > ask.max} onClick={() => send({ pick: picks })}>Confirm</button>}
          {ask.min === 0 && <button type="button" className="btnGhost" data-key="Q" onClick={() => send({ pick: [] })}>No</button>}
          <button type="button" className="btnGhost" onClick={onAside}>Look at the table</button>
        </div>
      </div>
    </div>
  );
}

function Starter({ view }: { view: View }) {
  const { g } = view;
  if (!g.starterRolls.some(Boolean)) return null;
  return (
    <>
      <h3>Roll for starting player</h3>
      <div className="diceRow">{g.players.map((p) => <div key={p.seat} className="slot"><DieFace die={{ v: g.starterRolls[p.seat] || 1, held: !g.starterRolls[p.seat], hit: false }} index={p.seat} throws={g.log.length} selected={false} hit={false} /><small>{p.name}</small></div>)}</div>
    </>
  );
}

function Draft({ view, at, send }: { view: View; at: number; send: Send }) {
  const { g, ask, you } = view;
  const order = [0, 1, 2, 3, 4, 5].map((i) => (g.starter + i) % 6);
  return (
    <section className="choice">
      <h2 className="sectionTitle"><span>{ask ? "Choose one pile" : "Drafting"}</span></h2>
      <p className="lead" style={{ marginBottom: "0.875rem" }}>{ask ? <>1 class and 1 ability card. The class sets your starting health. <Clock left={view.left} at={at} /></> : `${g.players[g.turn].name} is choosing…`}</p>
      <div className="draftSeats">{order.map((s) => <span key={s} className={`chip team${s % 2}${s === g.turn ? " now" : ""}`}><i className="pip" aria-hidden="true" />{g.players[s].name}{s === you ? " (you)" : ""}</span>)}</div>
      <div className="piles7">
        {g.piles.map((p, i) => {
          const body = <><ClassCard id={p.cls} /><AbilityCard id={p.ability.id} copy={p.ability.copy} />{p.taken !== null && <span className="price">{g.players[p.taken].name}</span>}</>;
          const open = p.taken === null && ask?.options.some((o) => o.id === String(i));
          return open ? <button key={i} type="button" className="draftPile" aria-label={`${CLASSES[p.cls].name} and ${ABILITIES[p.ability.id].name}`} onClick={() => send({ pick: [String(i)] })}>{body}</button>
            : <div key={i} className={`draftPile${p.taken !== null ? " taken" : ""}`}>{body}</div>;
        })}
      </div>
    </section>
  );
}

function Result({ view, net }: { view: View; net: Net }) {
  const { g, you } = view;
  const won = g.winner === g.players[you].team;
  const { cup } = view, best = champion(view);
  const button = !net.state.host ? <p className="trayNote">{cup?.next ? "The host starts the next game." : "The host can start another game."}</p>
    : cup?.next ? <button type="button" className="btnEpic" onClick={net.next}>Next game<small>{cup.game + 1} of {cup.games}</small></button>
      : <button type="button" className="btnEpic" onClick={net.again}>Play again<small>Same table</small></button>;
  return (
    <>
      {best ? <h2 className="logo small champion">{best}</h2>
        : <h2 className="logo small" style={{ fontSize: "clamp(2.375rem, 5vw, 4.25rem)" }}>{g.winner === "draw" ? "Draw" : won ? "Victory" : "Defeat"}</h2>}
      <p>{g.winner === "draw" ? "All players are dead." : `Team ${"AB"[g.winner as number]} wins in round ${g.round}, with ${g.players.filter((p) => p.team === g.winner).reduce((n, p) => n + p.hp, 0)} health left.`}{cup && (g.winner === "draw" ? " Nobody gets points." : " Each of them gets that many points.")}</p>
      {cup && <><Standings view={view} /><NextTeams view={view} />{button}</>}
      <Titles view={view} />
      <GameStats view={view} />
      <GameUses view={view} />
      <GameLuck view={view} />
      <SaveLog net={net} view={view} />
      {!cup && button}
    </>
  );
}
