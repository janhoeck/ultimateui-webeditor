import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

export default defineConfig({
  plugins: [react()],
  resolve: {
    tsconfigPaths: true,
  },
  test: {
    globals: true,
    environment: "node",
    environmentMatchGlobs: [["test/ui/**", "jsdom"]],
    setupFiles: ["./test/setup.ts"],
  },
});
