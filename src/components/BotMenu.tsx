"use client";
import { SPEEDS, type Options } from "@/net/table";
import Icon from "./Icon";
import Popover from "./Popover";

export const speedName = (n: number) => (n === 1 ? "Normal" : `${n}×`);

/** For the host, during the game: how fast the bots play. */
export default function BotMenu({ options, onChange }: { options: Options; onChange: (o: Options) => void }) {
  return (
    <Popover button={<Icon name="bot" label="Bots" />}>
      <b className="popoverTitle">Bot speed</b>
      <span className="speeds" role="group" aria-label="Bot speed">
        {SPEEDS.map((n) => <button key={n} type="button" className="barButton" aria-pressed={options.speed === n} onClick={() => onChange({ ...options, speed: n })}>{speedName(n)}</button>)}
      </span>
    </Popover>
  );
}
