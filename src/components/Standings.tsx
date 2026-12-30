import { ranking } from "@/net/cup";
import type { View } from "@/net/table";

/** The points of a tournament so far. */
export default function Standings({ view }: { view: View }) {
  const { cup, you } = view;
  if (!cup) return null;
  const rows = ranking(cup.rows), games = Array.from({ length: cup.games }, (_, i) => i);
  return (
    <table className="gameStats standings" aria-label="Tournament">
      <thead><tr><th scope="col">Tournament</th>{games.map((i) => <th key={i} scope="col" title={`Game ${i + 1}`}>{i + 1}</th>)}<th scope="col">Points</th></tr></thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.seat} className={r.seat === you ? "yourRow" : undefined}>
            <th scope="row"><span className="place">{r.place}</span>{r.name}</th>
            {games.map((i) => <td key={i}>{r.past[i]?.points ?? "·"}</td>)}
            <td className={r.place === 1 && r.total ? "top" : undefined}>{r.total}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const list = (names: string[]) => (names.length < 2 ? names.join() : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);
/** Who won the tournament, once the last game is over. */
export function champion(view: View): string | null {
  const { cup } = view;
  if (!cup || view.g.phase !== "over" || cup.game < cup.games) return null;
  const first = ranking(cup.rows).filter((r) => r.place === 1);
  return first.length === 1 ? `${first[0].name} wins the tournament` : `${list(first.map((r) => r.name))} share the win`;
}
export function NextTeams({ view }: { view: View }) {
  const next = view.cup?.next;
  if (!next) return null;
  const team = (t: number) => list(next.filter((_, seat) => seat % 2 === t).map((seat) => view.seats[seat].name));
  return <p>Next game: {team(0)} against {team(1)}.</p>;
}
