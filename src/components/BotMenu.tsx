"use client";
import { SPEEDS, type Options } from "@/net/table";
import Icon from "./Icon";
import Popover from "./Popover";

export const speedName = (n: number) => (n === 1 ? "Normal" : `${n}×`);

/** For the host, during the game: how fast the bots play, and whether they help the players choose dice. */
export default function BotMenu({ options, onChange }: { options: Options; onChange: (o: Options) => void }) {
  return (
    <Popover button={<Icon name="bot" label="Bots" />}>
      <b className="popoverTitle">Bot speed</b>
      <span className="speeds" role="group" aria-label="Bot speed">
        {SPEEDS.map((n) => <button key={n} type="button" className="barButton" aria-pressed={options.speed === n} onClick={() => onChange({ ...options, speed: n })}>{speedName(n)}</button>)}
      </span>
      <b className="popoverTitle">Suggest button</b>
      <span className="speeds two" role="group" aria-label="Suggest button">
        {[0, 1].map((n) => <button key={n} type="button" className="barButton" aria-pressed={options.suggest === n} onClick={() => onChange({ ...options, suggest: n })}>{n ? "On" : "Off"}</button>)}
      </span>
      <small className="popoverHint">Shows everybody at the table which dice a bot would set aside.</small>
    </Popover>
  );
}
