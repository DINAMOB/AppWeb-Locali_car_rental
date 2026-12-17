import "server-only";
import pg from "pg";
import { env } from "@/lib/env";

// Scheduled tasks (/api/cron/*): one run at a time. A run slower than the schedule (SMTP, Stripe)
// or a manual call while one is running would otherwise read the same rows and send the same
// emails twice. The lock is a Postgres session advisory lock held on a connection of its own,
// opened for the run and closed after it: no time limit (a transaction timeout would drop the
// lock while the task goes on), and the lock goes with the connection, even if the process dies.
// The steps use the app's own connections.

/** A database that does not answer fails the run quickly instead of leaving it hanging. */
const CONNECT_TIMEOUT_MS = 5000;

/**
 * Runs `task` unless another run of `name` holds the lock: then null, nothing done. Throws when
 * the lock's connection cannot be opened (database down): the caller reports the failure.
 */
export async function withCronLock<T>(name: string, task: () => Promise<T>): Promise<T | null> {
  const client = new pg.Client({
    connectionString: env.DATABASE_URL,
    connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
  });
  // A dropped connection only ends the lock: logged, never an unhandled error.
  client.on("error", (e) => console.error(`[cron] ${name} lock connection:`, e.message));
  try {
    await client.connect();
  } catch (e) {
    await client.end().catch(() => {});
    throw e;
  }
  try {
    const { rows } = await client.query<{ locked: boolean }>(
      "SELECT pg_try_advisory_lock(hashtext($1)) AS locked",
      [`locali-cron:${name}`],
    );
    if (!rows[0]?.locked) return null;
    return await task();
  } finally {
    // Closing the session releases the lock.
    await client.end().catch(() => {});
  }
}

/**
 * One step of a scheduled task: an error is logged and reported, the next steps still run (a
 * failing email must not keep the drafts or the deletions from being done).
 */
export async function cronStep<T>(
  name: string,
  step: () => Promise<T>,
): Promise<T | { error: true }> {
  try {
    return await step();
  } catch (e) {
    console.error(`[cron] ${name} failed:`, e instanceof Error ? e.message : e);
    return { error: true };
  }
}
