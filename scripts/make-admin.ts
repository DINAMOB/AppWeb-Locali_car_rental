// Makes an existing account ADMIN, from the server console. Used once in production for the
// first admin (the seed refuses to run there); later admins are named from /admin/users.
// The person signs up on the site first, then: npm run make-admin -- someone@example.com
// (docker compose: see docs/deploy-ovh.md). Logged in the audit trail like a change made in
// the back office.
import { prisma } from "@/lib/prisma";

const email = process.argv[2]?.trim().toLowerCase();

async function main() {
  if (!email) throw new Error("Usage: npm run make-admin -- <email>");
  const user = await prisma.user.findFirst({
    where: { email, deletedAt: null },
    select: { id: true, role: true },
  });
  if (!user)
    throw new Error(`No active account with the email ${email}: sign up on the site first.`);
  if (user.role === "ADMIN") {
    console.log(`${email} is already ADMIN.`);
    return;
  }
  await prisma.$transaction([
    prisma.user.update({ where: { id: user.id }, data: { role: "ADMIN" } }),
    prisma.auditLog.create({
      data: {
        actorId: null,
        actorName: "Server console (make-admin)",
        action: "user.role",
        targetType: "user",
        targetId: user.id,
        details: { from: user.role, to: "ADMIN" },
      },
    }),
  ]);
  console.log(`${email} is now ADMIN. Two-factor sign-in is required at the first admin visit.`);
}

main()
  .catch((e: unknown) => {
    console.error("make-admin failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
