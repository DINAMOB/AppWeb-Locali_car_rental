// Scheduled purge of personal data past its retention period, from the command line (same
// code as POST /api/cron/purge). Usage: npm run purge, or npm run purge:dry to only count.
import { prisma } from "@/lib/prisma";
import { runRetention } from "@/server/retention";

const dryRun = process.argv.includes("--dry-run");

runRetention(new Date(), { dryRun })
  .then((report) => console.log(JSON.stringify(report, null, 2)))
  .catch((e: unknown) => {
    console.error("Purge failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
