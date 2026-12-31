"use client";
import { EMOTES, type Net } from "@/net/session";
import Icon from "./Icon";
import Popover from "./Popover";

/** On a phone most seats are below the edge of the screen, so there the emotes are also shown at the bottom, with a name. */
export function EmoteBar({ net }: { net: Net }) {
  const { view, emotes } = net.state;
  return (
    <div className="emoteBar" aria-hidden>
      {view && emotes.map((x) => <span key={x.n}><b>{view.g.players[x.seat].name}</b> {EMOTES[x.e][0]}</span>)}
    </div>
  );
}
/** Something to say without a chat. It shows at your seat for a few seconds. */
export default function Emotes({ net }: { net: Net }) {
  return (
    <Popover once button={<Icon name="smile" label="Emotes" />}>
      <span className="emotes" role="group" aria-label="Emotes">
        {EMOTES.map(([face, name], i) => <button key={name} type="button" className="barButton" aria-label={name} title={name} onClick={() => net.emote(i)}>{face}</button>)}
      </span>
    </Popover>
  );
}
