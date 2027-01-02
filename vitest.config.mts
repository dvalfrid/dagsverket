import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)) } },
  test: {
    environment: "node",
    projects: [
      {
        extends: true,
        test: { name: "unit", include: ["tests/**/*.test.ts"], exclude: ["tests/routes.test.ts"] },
      },
      {
        extends: true,
        test: {
          name: "routes",
          include: ["tests/routes.test.ts"],
          globalSetup: ["tests/routeSetup.ts"],
        },
      },
    ],
  },
});
