"use client";
import { useState } from "react";
import type { View } from "@/net/table";

interface Tip { id: string; when: (v: View) => boolean; title: string; text: string }
const mine = (v: View) => v.g.turn === v.you && v.g.phase === "play";
/** In a practice game, each the first time it applies. The first one that fits is shown. */
const TIPS: Tip[] = [
  { id: "over", when: ({ g }) => g.phase === "over", title: "That was a whole game", text: "Everybody gets a title for how they played, and below are the statistics. Now host a table and send the code to your friends." },
  { id: "draft", when: ({ g, ask }) => g.phase === "draft" && !!ask, title: "Pick your first class", text: "Click a pile. You get its class, whose health becomes yours, and its ability card. Something with a lot of health, such as Warrior or Dwarf, is a good start." },
  { id: "zero", when: (v) => mine(v) && v.g.round === 0 && !!v.ask, title: "Round 0: getting ready", text: "Classes don't work yet and nobody attacks. Cards you can play now are lit: click one, then Play. Cards that give you classes, such as Level up, are great now. Otherwise end your turn." },
  { id: "dead", when: ({ g, you }) => g.phase === "play" && g.round > 0 && g.players[you].hp <= 0, title: "You are dead, for now", text: "Your team plays on, and a card such as Revive can bring you back. You win together, even from the grave." },
  { id: "hand", when: ({ ask }) => ask?.kind === "pick" && ask.safe, title: "Too many cards", text: "You are over the hand-limit. Play cards or discard them until few enough are left." },
  { id: "respond", when: ({ ask }) => ask?.kind === "window", title: "You may respond", text: "Something happened that you can react to. Play a lit card, use an ability, or pass. Nothing useful in sight? “Pass until my turn” skips these questions." },
  { id: "turn", when: (v) => mine(v) && v.ask?.title === "Your turn", title: "Your turn", text: "First play the cards you want: you can play as many as you like. Then make your attack roll. Your target, with the red border, is the next enemy clockwise." },
  { id: "attack", when: ({ g, ask }) => ask?.kind === "act" && g.roll?.kind === "attack", title: "The attack roll", text: "You want more than 30 in total. Click the dice you keep, at least one, usually the 6's and 5's. The rest is thrown again. “Suggest” picks the best dice for you." },
  { id: "damage", when: ({ g, ask }) => ask?.kind === "act" && g.roll?.kind === "damage", title: "The damage roll", text: "Everything above 30 is your target number. Only dice with that number count, and each adds its own value. Keep going as long as you roll more of them." },
  { id: "low", when: ({ g, you }) => g.tally[you].deeds.fails > 0, title: "Under 30 hurts", text: "You take the difference to 30 as damage yourself. That happens to everybody: with dice, courage and luck are the same thing." },
  { id: "look", when: (v) => v.g.round > 0 && v.g.phase === "play" && !mine(v), title: "While others play", text: "Click any card to read it. Point at a player, or tap them, to see whom they attack. The log tells what happened, and Rules explains the words." },
];

export default function Coach({ view }: { view: View }) {
  const [seen, setSeen] = useState<string[]>([]);
  const [off, setOff] = useState(false);
  const tip = off ? undefined : TIPS.find((t) => !seen.includes(t.id) && t.when(view));
  if (!tip) return null;
  return (
    <aside className="coach panel" role="status" key={tip.id}>
      <h3>{tip.title}</h3>
      <p>{tip.text}</p>
      <div className="actRow">
        <button type="button" className="btnEpic" onClick={() => setSeen([...seen, tip.id])}>Got it</button>
        <button type="button" className="btnGhost" onClick={() => setOff(true)}>No more tips</button>
      </div>
    </aside>
  );
}
