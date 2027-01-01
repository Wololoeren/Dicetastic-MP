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
- **What Druid shares ends when Druid changes hands**, and not only when it is discarded. The new owner gains Druid, so
  they may share a class themselves.
- **Witch** gains +2 to the *next* attack-score for each 5 set aside in an attack roll. The original card gives +1 to the attack-score of the
  same roll. In bot games Witch was the weakest class.
- **Shaman** draws once per turn, in the turn of any player, however many 1's and 2's are set aside. The original card draws for every die.
  In bot games Shaman was the strongest class.
- **Starting health** is balanced with bot games, in steps of 5 and by at most 10. 5 health is worth about 2.5 percentage points of win
  chance. The original numbers are in `HEALTH` in `scripts/make-cards.mjs`.
  - −10: Shaman 20, Halfling 20, Bard 20, Sergeant 30, Warrior 40, Tinker 20, Necromancer 20, Joker 30
  - −5: General 25, Beast-Master 25, Druid 25, Mentor 25, Rogue 25, Hunter 25, Fishkin 25
  - +5: Imp 35, Shield-Master 35, Ranger 35, Cleric 35, Enchanter 35, Gnome 35, Wizard 35, Elf 35, Angel 35, Thief 35, Devil 30, Mage 30, Death knight 35, Dragon 35, Ghost 35, Witch 30
  - +10: Dwarf 40, Monster 40, Vampire 40, Mystic 40
- **Scope** also deals 3 damage to the chosen player, after the main targets have changed.

## Open for discussion

1. **Zombie** saves a player from death once per turn, as the card says. The prototype did it once per round.
2. **Endless Level up.** When every class is in play and the ability deck runs out, a player can play Level up, draw another one,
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
- Cook flips one rolled die per throw.
- Witch's self-inflicted damage also counts 5's in damage rolls.
- Medusa at 37 or higher: every enemy takes 5 for each of your own inactive classes, and your turn ends.

## The draft

- Counted clockwise from the starting player, the order of choosing is 1st, 2nd, 4th, 3rd, 6th, 5th. By team that is A B B A B A. Going
  clockwise, the starting team won 57% of the drafted bot games, now 51%. Turns still go clockwise.

## Classes and cards

- Dual class and Triple class never give the same class twice. Beast-Master, discarded against Ooze and the last class left to draw,
  would otherwise come back forever.
- "When gained" effects of a class from the draft (Mage, Halfling, Psychic, Druid) wait for round 1, when classes are enabled.
- Getting a class from another player (Mind-games, Pirate, Joker, Merge, Generosity) is gaining it. So Druid, Mage, Halfling and Psychic
  do what they do when gained, for the new owner, and Ooze reacts. Sharing a class is not gaining it.
- What happens because of Ooze's damage does not set off that damage again. With Joker, who swaps classes when hit, it would never end.
- Shared classes cannot be discarded or swapped, and do not count for a class-limit.
- Nobody has the same class twice. A player who already has a class, their own or shared, cannot share it again, and gaining the card
  itself replaces the shared one.
- Only a player's own classes can be shared. What is shared with you cannot be shared on. This goes for Enchanter, Druid and Symbiosis.
- What Enchanter shares also ends when that player is dead at the start of their next turn.
- The host sets the class-limit: 2, 3, 4 (unless changed) or 6. The original game has none. **Goblin's** limit of 2 overrules it for the
  other players, until Goblin is discarded, is inactive or its player is dead.
- The host sets the hand-limit: unlimited (unless changed), 3, 4 or 5. **Berserker's** limit of 1 overrules it for all players, for as long
  as Berserker works.
- Whoever has to discard for the hand-limit may play cards instead, until few enough are left: any-time cards, and cards for the end of a turn
  (Heal, Steal, Backstab). Bots do so too.
- Whoever is over a hand- or class-limit discards at the end of their turn. A limit never blocks drawing.
- Mystic reacts to every ability card its player would put on the discard pile: one that is discarded, and one that was played, after it
  has resolved. With Sergeant that is the player who really played it. "Any player" includes the Mystic's own player.
- What "Choose X of Y" does not keep was never in anybody's hand, so Mystic does not get it.
- Sergeant's team may play a card as if any living player had played it. The one who really played it still makes the choices.

## Timing

Round 0 goes in turn order: you may only play ability cards in your own turn, and nobody can respond with one. Otherwise whoever clicks
first would go first.

"Any time" needs a pause at a table without voices. The game stops at every moment somebody could respond to, and everybody who
can may play a card, use an Active or pass. Every other card can be played at any time, as soon as nothing is half resolved.
