# Dicetastic

The multiplayer game of **Dicetastic**, vanilla set: 3 against 3, six dice, 55 classes and a deck of 55 ability cards. Host a
table and share its code, join with a code, or view the cards. Bots take empty seats and play for anyone who disconnects.

**App:** <https://wololoeren.github.io/Dicetastic-MP/> *(once GitHub Pages is switched on)*

The rules are those of [Distastic-Rules](https://github.com/Wololoeren/Distastic-Rules) with the original card texts. Where
these leave room, [docs/RULINGS.md](docs/RULINGS.md) lists the reading the game uses.

## How a table works

- There is no server. The host's browser runs the game, and the others connect to it directly (WebRTC). PeerJS' free public
  broker introduces the browsers to each other; the code is the host's address there.
- The host has to keep the tab open. After a reload, **Continue hosting** restores the game and the others reconnect by themselves.
- Hands and decks stay with the host: everybody else only receives what they are allowed to see. The host could cheat, so
  play with people you trust.
- When something happens that you could respond to, the game waits: 10 seconds, or what the host sets. First played, first executed.
- Without a sign of life for 15 seconds a bot plays for you, until you are back. Somebody who joins late takes over a bot.
- Some strict networks (offices, some mobile carriers) block direct connections. Those would need a TURN relay, which costs money.

## Development

```bash
npm install
npm run dev       # http://localhost:3000
npm test          # rules tests, 400 whole bot games and table tests; a red test blocks the deploy
npm run build     # static export to out/
```

Pushing to `main` builds and deploys to GitHub Pages. In the repository settings, set **Pages → Source** to
**GitHub Actions** once. To try a table alone, open the app in two tabs.

| Where | What |
|---|---|
| `src/game/cards.ts` | Every card. Generated: `node scripts/make-cards.mjs` reads the CSV files of the sibling `Dicetastic` repo |
| `src/game/engine.ts` | The rules, as a generator that yields what happens and what somebody has to decide |
| `src/game/bot.ts` | What the bots choose |
| `src/net/table.ts` | Runs one game: seats, clocks, responses, bots, saving, and what each seat may see |
| `src/net/session.ts` | Hosting and joining |
| `src/components/` | The screens |
| `scripts/make-*.{sh,py}` | Music, voice and scenes, made with the sibling `VoiceTool` and `VideoAndImageTool` repos |
