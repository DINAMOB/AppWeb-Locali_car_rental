// Lists every "Unavailable" period of the vehicle calendars and, only when asked, deletes them:
//   npm run delete-unavailable                 lists them, changes nothing
//   npm run delete-unavailable -- --delete=12  deletes them, only if there are still exactly 12
// The number comes from the list: nothing added since it was read is deleted unseen.
// Other appointments, bookings and vehicle states are left alone. Logged in the audit trail.
import { prisma } from "@/lib/prisma";

const args = process.argv.slice(2);
const expected = args[0]?.match(/^--delete=(\d+)$/)?.[1];

const day = new Intl.DateTimeFormat("fr-FR", {
  dateStyle: "short",
  timeStyle: "short",
  timeZone: "Indian/Reunion",
});

async function main() {
  if (args.length > 1 || (args.length === 1 && !expected))
    throw new Error("Usage: npm run delete-unavailable [-- --delete=<number listed>]");

  const periods = await prisma.vehicleAppointment.findMany({
    where: { kind: "UNAVAILABLE" },
    select: {
      id: true,
      vehicleId: true,
      startAt: true,
      endAt: true,
      notes: true,
      vehicle: { select: { plate: true } },
    },
    orderBy: [{ vehicle: { plate: "asc" } }, { startAt: "asc" }],
  });
  const now = new Date();
  for (const p of periods) {
    const state = p.endAt <= now ? "past" : p.startAt <= now ? "running" : "upcoming";
    console.log(
      [p.vehicle.plate, `${day.format(p.startAt)} -> ${day.format(p.endAt)}`, state, p.notes ?? ""]
        .join(" | ")
        .trimEnd(),
    );
  }
  console.log(`${periods.length} "Unavailable" period(s).`);
  if (!expected) {
    if (periods.length > 0)
      console.log(
        `Nothing deleted. To delete them: npm run delete-unavailable -- --delete=${periods.length}`,
      );
    return;
  }
  if (Number(expected) !== periods.length)
    throw new Error(`${expected} expected, ${periods.length} found: nothing deleted.`);

  await prisma.$transaction(async (tx) => {
    const { count } = await tx.vehicleAppointment.deleteMany({
      where: { id: { in: periods.map((p) => p.id) }, kind: "UNAVAILABLE" },
    });
    if (count !== periods.length)
      throw new Error("The periods changed meanwhile: nothing deleted.");
    await tx.auditLog.createMany({
      data: periods.map((p) => ({
        actorId: null,
        actorName: "Server console (delete-unavailable)",
        action: "appointment.delete",
        targetType: "vehicle",
        targetId: p.vehicleId,
        details: {
          kind: "UNAVAILABLE",
          startAt: p.startAt.toISOString(),
          endAt: p.endAt.toISOString(),
        },
      })),
    });
  });
  console.log(`${periods.length} period(s) deleted.`);
}

main()
  .catch((e: unknown) => {
    console.error("delete-unavailable failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
