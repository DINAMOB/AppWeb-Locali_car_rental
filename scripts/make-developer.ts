// Makes an existing account the site's DEVELOPER, from the server console: a separate account
// with no back office access (no customer, vehicle or booking data), which answers the team's
// problem reports in /developer. The owner cannot grant or remove it from the site.
// The person signs up on the site first, then: npm run make-developer -- someone@example.com
// Add "--remove" to make it a plain customer account again. Logged in the audit trail.
import { prisma } from "@/lib/prisma";

const email = process.argv[2]?.trim().toLowerCase();
const remove = process.argv.includes("--remove");

async function main() {
  if (!email) throw new Error("Usage: npm run make-developer -- <email> [--remove]");
  const user = await prisma.user.findFirst({
    where: { email, deletedAt: null },
    select: { id: true, role: true },
  });
  if (!user)
    throw new Error(`No active account with the email ${email}: sign up on the site first.`);
  if (!remove && (user.role === "OWNER" || user.role === "ADMIN")) {
    throw new Error(`${email} is staff (${user.role}): use a separate account for the developer.`);
  }
  const to = remove ? "CLIENT" : "DEVELOPER";
  if (user.role === to) {
    console.log(`${email} is already ${to}.`);
    return;
  }
  if (remove && user.role !== "DEVELOPER") throw new Error(`${email} is not a developer account.`);
  await prisma.$transaction([
    prisma.user.update({
      where: { id: user.id },
      data: { role: to, adminPermissions: [], staffRoleId: null },
    }),
    prisma.auditLog.create({
      data: {
        actorId: null,
        actorName: "Server console (make-developer)",
        action: "user.role",
        targetType: "user",
        targetId: user.id,
        details: { from: user.role, to },
      },
    }),
  ]);
  console.log(
    remove
      ? `${email} is a customer account again.`
      : `${email} is now DEVELOPER: /developer only. Two-factor sign-in is required in production.`,
  );
}

main()
  .catch((e: unknown) => {
    console.error("make-developer failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
