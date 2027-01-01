import Sheet from "./Sheet";

const WORDS: [string, string][] = [
  ["Ability card", "Play it at any time unless it says otherwise. After resolving, it goes to the discard pile."],
  ["Active / Passive", "An Active is optional. A Passive always resolves when triggered."],
  ["Damage, extra-damage", "Damage comes from a damage roll or a new damage instance. Extra-damage is added on top of it."],
  ["Self-inflicted damage", "Damage with no attacker."],
  ["Spillover", "When you deal more damage than the target has health, the rest moves to the next valid target clockwise, as spillover-damage without an attacker. If no enemies remain, it hits yourself or the next ally clockwise."],
  ["Rollover", "All 6 dice set aside in a damage roll: roll 6 fresh dice and add to the same damage."],
  ["Overcharge", "With a target number above 6 you still roll for 6's. Each 6 counts as your target number."],
  ["Several target numbers", "Each die adds the target number it matches. With Monk and target number 5, a 5 adds 5 and a 1 adds 1."],
  ["Target", "Your main target is the next living enemy clockwise, unless an effect says otherwise. If it dies, the next living enemy clockwise from it takes over; if it is revived, it is your target again."],
  ["Dead, revive", "At 0 health a player is dead: no attacks, no cards, no damage, no healing. Revive returns them with 1 health, and their classes work again."],
  ["Heal, overheal", "You cannot heal above your starting health. The part that is wasted is overheal."],
  ["Inactive", "The class card is upside down and does nothing. You may reactivate one at the start of your turn."],
  ["Share", "You gain the effects of a shared class as if you owned it. It cannot be discarded, removed or transferred. When the original card is discarded, it is gone for everybody who shares it."],
  ["Gain", "You gain a class when you draw it, and also when you get it from another player: by a swap, a gift or a steal. Sharing a class is not gaining it."],
  ["Permanent", "Stays until the class is discarded."],
  ["Choose X of Y", "Draw Y cards, keep X, discard the rest."],
  ["Flip", "Turn a die upside down: 1 and 6, 2 and 5, 3 and 4. A flipped die does not count as rolled."],
  ["Steal", "Take a random card from another player."],
  ["Limits", "The host chooses a hand-limit of 3, 4, 5 or unlimited, and a class-limit of 2, 3, 4 or 6. A card such as Berserker or Goblin overrules it, until that card is gone or stops working. Shared classes do not count. Whoever is over a hand- or class-limit discards down to it at the end of their turn. Instead of discarding an ability card you may still play it, if it can be played then."],
];

export default function Rules({ onClose }: { onClose: () => void }) {
  return (
    <Sheet title="Rules" onClose={onClose}>
      <div className="rules">
        <p>Two teams of 3 sit around the table in alternating order. A team wins when every enemy is dead. If everybody is dead, it is a draw.</p>
        <h3>Before the first round</h3>
        <p>The highest roll chooses a starting player. Everyone chooses one of 7 piles with 1 class card and 1 ability card. Counted clockwise from the starting player, the order is 1st, 2nd, 4th, 3rd, 6th, 5th, so that choosing first is no advantage for a team. Your first class sets your starting health.</p>
        <p>In round 0 all classes are disabled, and nobody attacks. In turn order, everyone may play ability cards, only in their own turn. From round 1 on you may play them in any turn.</p>
        <h3>Attack roll</h3>
        <p>Roll 6 dice. After each throw, set aside at least 1 die and throw the rest again, until all are set aside. Their sum is your attack-score.</p>
        <p><b>Below 30:</b> take the difference as self-inflicted damage. <b>Exactly 30:</b> draw 1 ability card. <b>Above 30:</b> make a damage roll. Your target number is your attack-score − 30.</p>
        <h3>Damage roll</h3>
        <p>Roll 6 dice and set aside at least 1 die that matches your target number. Throw the rest again until no more target numbers appear. You may throw matching dice again too, but usually it is best to set them all aside. The sum of the set-aside dice is the damage to your target.</p>
        <h3>At this table</h3>
        <p>When something happens that you could respond to, the game waits for you: play a card, use an Active or pass. First played, first executed. Bots take empty seats, and the seats of players who lose their connection until they are back.</p>
        <h3>Keyboard</h3>
        <p><b>1 to 9</b> choose a die, a card or an answer. <b>Space</b> confirms, or passes when you may respond. <b>Q</b> says no, <b>W</b> passes until your turn, and <b>S</b> suggests dice if the host has turned that on in the bot menu.</p>
        <h3>Tournament</h3>
        <p>The host can choose 3, 5 or 7 games. The first game has the teams from the lobby; after that the teams are mixed, and no teams come back. Everybody on the winning team, also the dead, gets the health their whole team has left as points. A draw gives no points. The most points after the last game win; if equal, more games won, then more damage dealt.</p>
        <h3>Glossary</h3>
        <dl>{WORDS.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      </div>
    </Sheet>
  );
}
