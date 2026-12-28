import { expect, test } from "vitest";
import { assertWhole, run } from "./sim";

/** Bot games over one range of seeds. Each range is its own file, so vitest runs them side by side. */
export function games(from: number, n: number) {
  test(`bot games ${from} to ${from + n - 1} end with a result and never lose a card`, () => {
    let draws = 0;
    for (let s = from; s < from + n; s++) {
      const { g } = run(s * 7919, undefined, assertWhole);
      expect(g.winner).not.toBeNull();
      if (g.winner === "draw") draws++;
      const cards = [...g.abilityDeck, ...g.abilityDiscard, ...g.players.flatMap((p) => [...p.hand, ...p.front])].map((c) => c.uid);
      expect(cards.length).toBe(55);
      expect(new Set(cards).size).toBe(55);
    }
    expect(draws).toBeLessThan(n / 3);
  }, 60000);
}
