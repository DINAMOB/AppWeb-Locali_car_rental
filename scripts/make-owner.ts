// Makes an existing account the OWNER (highest grade), from the server console. There is one
// owner: the previous one becomes ADMIN with every right, so nobody is locked out.
// The person signs up on the site first, then: npm run make-owner -- someone@example.com
// (docker compose: see docs/deploy-ovh.md). Logged in the audit trail.
import { prisma } from "@/lib/prisma";
import { ADMIN_PERMISSIONS } from "@/server/roles";

const email = process.argv[2]?.trim().toLowerCase();

async function main() {
  if (!email) throw new Error("Usage: npm run make-owner -- <email>");
  const user = await prisma.user.findFirst({
    where: { email, deletedAt: null },
    select: { id: true, role: true },
  });
  if (!user)
    throw new Error(`No active account with the email ${email}: sign up on the site first.`);
  if (user.role === "OWNER") {
    console.log(`${email} is already OWNER.`);
    return;
  }
  await prisma.$transaction(async (tx) => {
    const previous = await tx.user.findMany({ where: { role: "OWNER" }, select: { id: true } });
    for (const { id } of previous) {
      await tx.user.update({
        where: { id },
        data: { role: "ADMIN", adminPermissions: [...ADMIN_PERMISSIONS] },
      });
      await tx.auditLog.create({
        data: {
          actorId: null,
          actorName: "Server console (make-owner)",
          action: "user.role",
          targetType: "user",
          targetId: id,
          details: { from: "OWNER", to: "ADMIN" },
        },
      });
    }
    await tx.user.update({
      where: { id: user.id },
      data: { role: "OWNER", adminPermissions: [] },
    });
    await tx.auditLog.create({
      data: {
        actorId: null,
        actorName: "Server console (make-owner)",
        action: "user.role",
        targetType: "user",
        targetId: user.id,
        details: { from: user.role, to: "OWNER" },
      },
    });
  });
  console.log(`${email} is now OWNER. Two-factor sign-in is required at the first admin visit.`);
}

main()
  .catch((e: unknown) => {
    console.error("make-owner failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
