import { configDefaults, defineConfig } from "vitest/config";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;

/** Side folders the game must never read from. Changes in them don't reload it, and tests in them don't run. */
const ASIDE = ["**/Archive-gitignore/**", "**/Temp-gitignore/**"];

export default defineConfig({
  base: "./",
  server: { port: Number(env?.PORT) || 5180, watch: { ignored: ASIDE } },
  build: { chunkSizeWarningLimit: 900 },
  // Some play out hours of plowing, which takes a few seconds.
  test: { testTimeout: 30000, exclude: [...configDefaults.exclude, ...ASIDE] },
});
