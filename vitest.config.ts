import { defineConfig, mergeConfig } from "vitest/config";

import app from "./vite.config.ts";

export default mergeConfig(app, defineConfig({
  test: {
    // Rutas escritas a propósito: sin esto también correría las copias de trabajo que viven en .claude/worktrees
    include: ["src/**/*.test.{ts,tsx}", "pruebas/**/*.test.ts"],
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
}));
