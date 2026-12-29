import qrcode from "qrcode-generator";

/** The squares of a QR code, true for dark. Scans with up to 15% of it unreadable. */
export function qrSquares(text: string): boolean[][] {
  const qr = qrcode(0, "M");
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, y) => Array.from({ length: n }, (_, x) => qr.isDark(y, x)));
}
