/* eslint-disable @next/next/no-img-element -- static export, no image optimiser */
import type { CSSProperties, ReactNode } from "react";
import { ABILITIES, CLASSES } from "@/game/cards";
import type { ClassInst } from "@/game/types";
import { asset } from "@/lib/assets";

interface FrameProps {
  name: string;
  art: string;
  tone: string;
  ribbon: string;
  /** The coin in the top-right corner, where Dicetastic prints a class's health. */
  coin?: ReactNode;
  children: ReactNode;
  under?: ReactNode;
  className?: string;
  tilt?: number;
  disabled?: boolean;
  pressed?: boolean;
  label?: string;
  onClick?: () => void;
}

/** A gold rim, a marble header, the art, a ribbon and a leather body. */
export function CardFrame({ name, art, tone, ribbon, coin, children, under, className = "", tilt = 0, disabled, pressed, label, onClick }: FrameProps) {
  const body = (
    <>
      <span className="gameCardInner">
        <span className="gcHeader"><span className="gcName">{name}</span></span>
        <span className="gcArt">
          <img src={asset(art)} alt="" draggable={false} loading="lazy" />
          <span className="gcType">{ribbon}</span>
        </span>
        <span className="gcBody">{children}</span>
      </span>
      <span className="gcGem" aria-hidden="true" />
      {coin !== undefined && <span className="gcCoin">{coin}</span>}
      {under}
    </>
  );
  const cls = `gameCard ${tone} ${className}${onClick && !disabled ? " live" : ""}${pressed ? " pressed" : ""}`;
  const style = { "--tilt": `${tilt}deg` } as CSSProperties;
  return onClick ? (
    <button type="button" className={cls} style={style} disabled={disabled} aria-pressed={pressed} aria-label={label} onClick={onClick}>{body}</button>
  ) : (
    <div className={cls} style={style}>{body}</div>
  );
}
type Extra = Partial<Pick<FrameProps, "className" | "tilt" | "under" | "disabled" | "pressed" | "onClick">>;

const TONE: Record<string, string> = {
  shield: "tDefence", heal: "tDefence", stealth: "tDefence", revive: "tDefence",
  luck: "tDice", bless: "tDice", curse: "tDice", assist: "tDice", supercharged: "tDice", dagger: "tDice", "critical-hit": "tDice",
  backstab: "tAttack", scope: "tAttack", demote: "tAttack", steal: "tAttack",
};

export function AbilityCard({ id, copy = 0, ...rest }: { id: string; copy?: number } & Extra) {
  const def = ABILITIES[id];
  const { symbol, quote } = def.copies[copy] ?? def.copies[0];
  return (
    <CardFrame name={def.name} art={`/art/cards/${id}.webp`} tone={`tAbility ${TONE[id] ?? "tTrick"}`} ribbon="Ability card" label={`${def.name}, ability card. ${def.text}`} {...rest}>
      <span className="gcEffect">{def.text}</span>
      <span className="gcQuote">“{quote}”</span>
      <span className="gcSymbol" aria-hidden="true">{symbol}</span>
    </CardFrame>
  );
}

export function ClassCard({ id, inst, ...rest }: { id: string; /** The card in play, with its state. */ inst?: ClassInst } & Extra) {
  const def = CLASSES[id];
  const state = inst ? `${inst.inactive ? " off" : ""}${inst.shared ? " lent" : ""}` : "";
  return (
    <CardFrame
      name={def.name} art={`/art/classes/${id}.webp`} tone="tClass" coin={def.hp} ribbon={inst?.shared ? "Shared" : inst?.inactive ? "Inactive" : def.tag}
      label={`${def.name}, ${def.tag} class, ${def.hp} health. ${def.abilities.map((a) => `${a.kind}: ${a.text}`).join(" ")}`} {...rest} className={`${rest.className ?? ""}${state}`}
    >
      {def.abilities.map((a) => <span key={a.text} className="gcAbility"><b>{a.kind}:</b> {a.text}</span>)}
      <span className="gcSymbol" aria-hidden="true">{def.symbol}</span>
    </CardFrame>
  );
}

/** What a class has saved up: permanent gains and Wizard's next attack. */
export function gains(c: ClassInst): string | null {
  const n = c.perm + c.bank;
  return n ? `+${n}` : null;
}

export function ClassToken({ inst, disabled, onClick }: { inst: ClassInst; /** Round 0. */ disabled: boolean; onClick: () => void }) {
  const def = CLASSES[inst.id];
  const off = inst.inactive || disabled;
  return (
    <button type="button" className={`token${off ? " off" : ""}${inst.inactive ? " flipped" : ""}${inst.shared ? " lent" : ""}`} onClick={onClick}
      title={`${def.name}${inst.shared ? " (shared)" : ""}${inst.inactive ? " (inactive)" : disabled ? " (disabled until round 1)" : ""}\n${def.abilities.map((a) => `${a.kind}: ${a.text}`).join("\n")}`}>
      <img src={asset(`/art/classes/${inst.id}.webp`)} alt="" draggable={false} />
      {def.name}
      {gains(inst) && <em>{gains(inst)}</em>}
    </button>
  );
}
export function AbilityToken({ id, onClick }: { id: string; onClick: () => void }) {
  return (
    <button type="button" className="token ability" onClick={onClick} title={`${ABILITIES[id].name}, put here by Mystic\n${ABILITIES[id].text}`}>
      <img src={asset(`/art/cards/${id}.webp`)} alt="" draggable={false} />
      {ABILITIES[id].name}
    </button>
  );
}
