import { defineConfig } from "vitest/config";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;

export default defineConfig({
  base: "./",
  server: { port: Number(env?.PORT) || 5180 },
  build: { chunkSizeWarningLimit: 900 },
  // ".sim.ts", not ".test.ts": the old game's test run in the parent folder
  // picks up every *.test.ts beneath it, and must not pick these up.
  // Some play out hours of plowing, which takes a few seconds.
  test: { include: ["tests/**/*.sim.ts"], testTimeout: 30000 },
});
