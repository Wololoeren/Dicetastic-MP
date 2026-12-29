import jsQR from "jsqr";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { expect, test } from "vitest";
import QrCode from "@/components/QrCode";

test("a scanner reads the invitation link from the QR code as it is drawn", () => {
  const link = "https://wololoeren.github.io/Dicetastic-MP/?join=UHZLE";
  const svg = renderToString(createElement(QrCode, { text: link, label: "Join" }));
  const n = Number(svg.match(/viewBox="0 0 (\d+)/)![1]), zoom = 5, size = n * zoom;
  const pixels = new Uint8ClampedArray(size * size * 4).fill(255);
  for (const [, x, y] of svg.matchAll(/M(\d+) (\d+)h1v1h-1z/g)) {
    for (let i = 0; i < zoom * zoom; i++) {
      const at = ((Number(y) * zoom + Math.floor(i / zoom)) * size + Number(x) * zoom + (i % zoom)) * 4;
      pixels.fill(0, at, at + 3);
    }
  }
  expect(jsQR(pixels, size, size)?.data).toBe(link);
});
