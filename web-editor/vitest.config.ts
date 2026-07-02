import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    globals: true,
    // UI test files opt into jsdom via a `// @vitest-environment jsdom` docblock.
    environment: "node",
    setupFiles: ["./test/setup.ts"],
    // Keep Playwright specs (e2e/) out of the vitest run.
    include: ["test/**/*.test.{ts,tsx}"],
  },
});
