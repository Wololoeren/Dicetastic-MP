# Dicetastic

The multiplayer game of **Dicetastic**, vanilla set: 3 against 3, six dice, 55 classes and a deck of 55 ability cards. Host a
table and share its code or QR code, join with a code, or view the cards. Bots take empty seats and play for anyone who disconnects.

**App:** <https://wololoeren.github.io/Dicetastic-MP/> *(once GitHub Pages is switched on)*

The rules are those of [Distastic-Rules](https://github.com/Wololoeren/Distastic-Rules) with the original cards, except for
some changed cards and starting health. [docs/RULINGS.md](docs/RULINGS.md) lists these, and how the game reads rules that leave room.

## How a table works

- There is no server. The host's browser runs the game, and the others connect to it directly (WebRTC). PeerJS' free public
  broker introduces the browsers to each other; the code is the host's address there.
- The host has to keep the tab open. After a reload, **Continue hosting** restores the game and the others reconnect by themselves.
- Hands and decks stay with the host: everybody else only receives what they are allowed to see. The host could cheat, so
  play with people you trust.
- When something happens that you could respond to, the game waits: 10 seconds, or what the host sets. First played, first executed.
- **Statistics** shows what everybody did in the game so far, and again at the end. **Download log** saves the whole game as a `.txt` file,
  with only what you could see yourself: not which cards others drew.
- **Luck** at the end compares every throw with the average of the same dice (`src/game/luck.ts`): attack rolls by the attack-score they
  lead to, damage rolls by how many dice show the target number. 50% is average. How well the dice were used doesn't count.
- The host sets the class-limit: 2, 3, 4 or 6. And the hand-limit: 3, 4, 5 or unlimited. The bots go by
  statistics of games with a class-limit of 4 and an unlimited hand.
- **Bot speed**: the host sets it before or during the game, up to 3 times as fast. On a player's own turn only the bots' decisions speed up.
- Every new game or tournament has other bots, with names from Futurama, South Park, and Rick and Morty (`BOTS` in `src/net/table.ts`).
- **Titles**: at the end everybody gets one of over 200 titles for how they played, with three ranks (`src/lib/titles.ts`). `npm run titles` measures
  how rare everything is, so that the title in which somebody stands out most wins. 50 combos and 25 counters of two classes have their own
  titles (`src/lib/pair-titles.ts`); a combo also counts between allies, and a counter has a title for both ends.
- **Learn to play** starts a practice game against bots with tips, without a connection and without clocks (`src/components/Coach.tsx`).
- **Suggest** picks the dice a bot would set aside. It is on in Learn to play; at other tables the host can turn it on in the bot menu,
  for everybody. During a damage roll, and when you choose whom to damage, the game shows what it would
  really cost that player if nobody responds (`foresee` in `src/game/engine.ts`).
- **Pass until my turn** passes on every response until your next turn, unless a hit would kill you.
- **Emotes**: only their number is sent, so nobody can send anything else.
- **Keyboard**: for the left hand. 1 to 9 choose, Space confirms and passes, Q says no, W passes until your turn, S suggests dice (if that is on).
- The host's settings are remembered in the browser for the next table. While it is your turn the title of the tab says so, phones vibrate
  (not iPhones), and the screen stays on.
- **Tournament**: the host can choose 3, 5 or 7 games with mixed teams (`src/net/cup.ts`). Everybody on the winning team gets the health their
  team has left as points, and the most points at the end win. Bots keep their points too; whoever takes over a bot takes over its points.
- Without a sign of life for 15 seconds a bot plays for you, until you are back. Somebody who joins late takes over a bot.
- Some strict networks (offices, some mobile carriers) block direct connections. Those would need a TURN relay, which costs money.

## Development

```bash
npm install
npm run dev       # http://localhost:3000
npm test          # rules tests, 400 whole bot games and table tests; a red test blocks the deploy
npm run build     # static export to out/
npm run titles    # measures from where the titles at the end have rank 1, 2 and 3
npm run stats     # measures how strong every card is, for the bots and the Statistics page
```

Pushing to `main` builds and deploys to GitHub Pages. In the repository settings, set **Pages → Source** to
**GitHub Actions** once. To try a table alone, open the app in two tabs.

### Statistics

In developer mode (`npm run dev`, or `?dev` behind the address) the menu has a **Statistics** page. It shows what every card does to
the chance to win, and can run new simulations. `npm run stats` does the same on more processor cores and saves the result for the
bots; the top of `scripts/stats.mjs` lists its options. New cards are measured as soon as they are in `cards.ts`; until then the
bots treat them as average. `npm run stats -- --pairs` measures synergy (two classes on one player, or on allies) and counters
(against enemies) with a million games, about 20 minutes; bots use it to draft, choose and swap classes. Starting cards are dealt at random in a simulation, because drafted cards go to whoever chooses first.

| Where | What |
|---|---|
| `src/game/cards.ts` | Every card. Generated: `node scripts/make-cards.mjs` reads the CSV files of the sibling `Dicetastic` repo |
| `src/game/engine.ts` | The rules, as a generator that yields what happens and what somebody has to decide |
| `src/game/bot.ts` | What the bots choose |
| `src/game/simulate.ts`, `stats.ts`, `pairs.ts` and their `.json` | Whole games between bots, what is counted, and the saved result the bots go by |
| `src/net/table.ts` | Runs one game: seats, clocks, responses, bots, saving, and what each seat may see |
| `src/net/session.ts` | Hosting and joining |
| `src/components/` | The screens |
| `scripts/make-*.{sh,py}` | Music, voice and scenes, made with the sibling `VoiceTool` and `VideoAndImageTool` repos |
