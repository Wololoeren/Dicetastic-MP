import { useMemo } from "react";
import { qrSquares } from "@/lib/qr";

/** The light border every scanner needs, in squares. */
const EDGE = 4;

export default function QrCode({ text, label }: { text: string; label: string }) {
  const { size, path } = useMemo(() => {
    const rows = qrSquares(text);
    return { size: rows.length + 2 * EDGE, path: rows.flatMap((row, y) => row.map((dark, x) => (dark ? `M${x + EDGE} ${y + EDGE}h1v1h-1z` : ""))).join("") };
  }, [text]);
  return <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={label} shapeRendering="crispEdges"><path fill="#fff" d={`M0 0h${size}v${size}H0z`} /><path fill="#140b05" d={path} /></svg>;
}
