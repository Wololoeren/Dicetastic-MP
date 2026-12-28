import { defineConfig } from "vitest/config";
import { fileURLToPath } from "url";

/** No DOM: the screen test only renders to text, so the tests need
 * nothing but the "@/" alias the app itself uses. */
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  esbuild: { jsx: "automatic" },
  test: { include: ["tests/**/*.test.{ts,tsx}"] },
});
