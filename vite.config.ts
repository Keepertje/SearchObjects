import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/SearchObjects/",
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
});
