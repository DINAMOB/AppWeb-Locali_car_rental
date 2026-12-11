import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";
import { testDatabaseUrl } from "./src/test/db-setup.mjs";

const here = (path: string) => fileURLToPath(new URL(path, import.meta.url));

// Two projects:
// - unit: pure code (src/lib…), no database. Run by `npm run check`.
// - db: *.db.test.ts, against a real Postgres (`npm run test:db`), the rules only the database
//   enforces (Booking_no_overlap, vehicle lock, transactions). A database of their own, emptied
//   before each test, never the dev one (src/test/db-setup.mts).
export default defineConfig({
  resolve: {
    alias: {
      "@": here("./src"),
      // As in the CLI scripts (scripts/allow-server-only.mjs): no browser bundle to protect here.
      "server-only": here("./scripts/server-only-empty.cjs"),
    },
  },
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          include: ["src/**/*.test.ts"],
          exclude: ["src/**/*.db.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "db",
          include: ["src/**/*.db.test.ts"],
          globalSetup: ["src/test/db-setup.mts"],
          // One database for every file: files run one after another.
          fileParallelism: false,
          hookTimeout: 30_000,
          env: {
            DATABASE_URL: testDatabaseUrl(),
            BETTER_AUTH_SECRET: "test-only-secret-at-least-32-characters",
            BETTER_AUTH_URL: "http://localhost:3000",
            NODE_ENV: "test",
          },
        },
      },
    ],
  },
});
