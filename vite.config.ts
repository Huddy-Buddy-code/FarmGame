import { defineConfig } from "vitest/config";

const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env;

export default defineConfig({
  base: "./",
  server: { port: Number(env?.PORT) || 5180 },
  build: { chunkSizeWarningLimit: 900 },
  // Some play out hours of plowing, which takes a few seconds.
  test: { testTimeout: 30000 },
});
