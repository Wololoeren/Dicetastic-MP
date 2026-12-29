# Rulings

The readings this game uses where the rules README and the cards leave room. Unless listed as decided, each is a proposal, open for discussion.

## Which version of a card

The card texts come from the CSV files of the prototype, which its handoff calls the source of truth. The printed cards differ in:

| Card | Used here (CSV) | Printed |
|---|---|---|
| Druid | 1's count 2 | 1's count 3 |
| Treasure map | 1 of 4 | 1 of 5 |
| Symbiosis | share 1 class each | share all |
| Dagger | works at any attack-score | |
| Revive | 1 health, then heal 5 | |
| Death knight | "after" | "when" |

Where the prototype's code and the rules README differ, the README wins.

## Decided

- **Spillover onto the winners stays.** When the last enemy dies, what is left of the damage hits yourself and then your allies, as
  the rules say. A big final blow can kill the winning team too, which makes the game a draw (12% of bot games).

- **Sergeant only makes enemies set aside an extra die on attack rolls with 6 dice.** The original card says 6, 5 or 4 dice. In 200,000
  bot games a team which started with that Sergeant won about 70%, far more than with any other class.

- **Monster** only has *enemies* with a shared class as additional targets. The original card says "any player", allies included.
- **Berserker's** hand-limit of 1 is for all players, on both teams. It stops while Berserker's player is dead or the class is inactive.
  The original card only says "Hand-limit is 1".
- **Demon** draws 3 ability cards when any player dies, instead of 1.
- **Merge** takes all classes from one ally, who then draws that many new classes. It has no limit of 4. The original card steals classes
  from allies, but never the last one and up to 4. Classes which are shared with the ally are not taken and do not count.
- **Stealth** moves everybody who has a player as main target to the next living player of the same team clockwise, for the rest of the
  game. You may hide yourself too. The original card makes a player untargetable for one round.
- **Luck** rerolls *all* free dice, also those which match, instead of up to 3 of your choice. It works on any roll, so also on a good
  throw of an enemy.
- **Every die adds its own target number.** With more than one target number, as with Monk, a 1 adds 1 and not the other target number.
- **A shared class goes when the original card is discarded**, for everybody who shares it. When the original only moves to another
  player, the sharing goes on.
- **What Druid shares ends when Druid changes hands**, and not only when it is discarded. The new owner shares nothing: moving a class
  is not gaining it.
- **Scope** also deals 3 damage to the chosen player, after the main targets have changed.

## Open for discussion

1. **Hand-limit 3.** It comes from the prototype; the README has no number.
2. **Zombie** saves a player from death once per turn, as the card says. The prototype did it once per round.
3. **Endless Level up.** When every class is in play and the ability deck runs out, a player can play Level up, draw another one,
   and go on forever, also with an ally's Hunter dealing 3 damage each time. About 1 in 100,000 bot games gets there. Bots stop after 30
   cards in one turn; people may go on. *Suggestion: at most 30 cards in one turn for everybody, or Level up needs a class to draw.*

## Damage

- Spillover has no attacker. So "when you deal damage" classes such as Rogue do not add to it, but Demon doubles it for whoever
  takes it, also on Demon's own team.
- All damage can spill over, also damage that does not come from a damage roll.
- If your main target dies, the next living enemy clockwise *from the dead target* takes over.
- Effects at the same moment: the player with the most recent turn first, then classes from left to right. You may reorder your
  classes on your own turn.
- Imp's extra-damage makes the self-inflicted damage of any player 1 higher, instead of being a separate hit.
- Shield, Warrior, Beast-Master and Demon hunter are only offered to the team of the player who takes the damage.
- Supercharged works on your own damage roll. Bless, Curse and Critical hit are offered at the end of a damage roll.

## Dice

- In a damage roll you set aside at least 1 die that matches in every throw, and choose whether to throw the others again. After a
  combination of Medusa or Ranger, or Beast-Master's die, you may roll on without setting aside more.
- Luck and Assist only change dice that are not set aside yet.
- Druid's 1's in a combination count as +1.
- Shaman draws for each die. Cook flips one rolled die per throw.
- Witch's self-inflicted damage also counts 5's in damage rolls.
- Medusa at 37 or higher: every enemy takes 5 for each of your own inactive classes, and your turn ends.

## Classes and cards

- Dual class and Triple class never give the same class twice. Beast-Master, discarded against Ooze and the last class left to draw,
  would otherwise come back forever.
- "When gained" effects of a class from the draft (Mage, Halfling, Psychic, Druid) wait for round 1, when classes are enabled.
- Moving a class (swap, give, steal, Joker) is not gaining it.
- Shared classes cannot be discarded or swapped, and do not count for a class-limit.
- Nobody has the same class twice. A player who already has a class, their own or shared, cannot share it again, and gaining the card
  itself replaces the shared one.
- Only a player's own classes can be shared. What is shared with you cannot be shared on. This goes for Enchanter, Druid and Symbiosis.
- What Enchanter shares also ends when that player is dead at the start of their next turn.
- Whoever is over a hand- or class-limit discards at the end of their turn. A limit never blocks drawing.
- Mystic reacts to cards that are discarded, not to cards that are played.
- Sergeant's team may play a card as if any living player had played it. The one who really played it still makes the choices.

## Timing

"Any time" needs a pause at a table without voices. The game stops at every moment somebody could respond to, and everybody who
can may play a card, use an Active or pass. Every other card can be played at any time, as soon as nothing is half resolved.
