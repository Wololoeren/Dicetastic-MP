import type { Die } from "@/game/types";

const PIPS: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };

export default function DieFace({ die, index, throws, selected, hit, onClick }: {
  die: Die; index: number; throws: number; selected: boolean; hit: boolean; onClick?: () => void;
}) {
  return (
    <button
      type="button" disabled={!onClick} onClick={onClick} aria-pressed={selected}
      aria-label={`Die ${index + 1}: ${die.v}${die.held ? ", set aside" : ""}`}
      className={`die${die.held ? " held" : ""}${selected ? " selected" : ""}${hit ? " hit" : ""}`}
    >
      {/* A new key restarts the tumble, but only for dice that were thrown. */}
      <span key={die.held ? "held" : throws} className="dieFace" style={{ animationDelay: `${index * 35}ms` }}>
        {PIPS[die.v].map((p) => <i key={p} style={{ gridArea: `${Math.ceil(p / 3)} / ${((p - 1) % 3) + 1}` }} />)}
      </span>
    </button>
  );
}
