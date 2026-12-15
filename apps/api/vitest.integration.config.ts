import swc from "unplugin-swc";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [
    swc.vite({
      module: { type: "es6" },
    }),
  ],
  test: {
    environment: "node",
    globalSetup: ["./test/integration-global-setup.ts"],
    include: ["test/**/*.spec.ts"],
    passWithNoTests: true,
    fileParallelism: false,
  },
});
