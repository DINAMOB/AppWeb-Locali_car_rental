// Database tests (*.db.test.ts, `npm run test:db`): run once before them, in the main process.
// Their database is the dev one's name + "_test" (locali_test), or TEST_DATABASE_URL. It is created
// if missing and brought up to date with the migrations, the hand-written constraints included.
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parse } from "dotenv";
import pg from "pg";

/** Every test empties it: the name must say it is a test database. */
export function testDatabaseUrl(): string {
  const explicit = process.env.TEST_DATABASE_URL;
  const base =
    process.env.DATABASE_URL ??
    (existsSync(".env") ? parse(readFileSync(".env")).DATABASE_URL : undefined);
  if (!explicit && !base) return "postgresql://localhost/missing_test"; // unit runs need none
  const url = new URL(explicit ?? base!);
  if (!explicit) url.pathname = `${url.pathname}_test`;
  if (!/^\/\w+_test$/.test(url.pathname)) {
    throw new Error(`Test database name must end with _test (it is emptied): ${url.pathname}`);
  }
  return url.toString();
}

export async function setup() {
  const url = testDatabaseUrl();
  const name = new URL(url).pathname.slice(1);
  const server = new URL(url);
  server.pathname = "/postgres";
  const client = new pg.Client({ connectionString: server.toString() });
  await client.connect();
  try {
    const found = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [name]);
    if (found.rowCount === 0) await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
  execFileSync(process.execPath, ["node_modules/prisma/build/index.js", "migrate", "deploy"], {
    env: { ...process.env, DATABASE_URL: url, DIRECT_URL: url },
    stdio: ["ignore", "ignore", "inherit"],
  });
}
