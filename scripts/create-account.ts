// Creates an account from the server console, without the public sign-up and without an email
// round trip: for a staff address whose mailbox does not exist yet (e.g. direction@…).
// A random temporary password is printed once; the person changes it in /account/security at
// the first sign-in (and sets up two-factor with an authenticator app, required for staff).
// Then give the grade: npm run make-owner -- <email>  (or make-admin).
//   npm run create-account -- direction@locali.re "Direction Locali"
import { randomBytes } from "node:crypto";
import { hashPassword } from "better-auth/crypto";
import { z } from "zod";
import { prisma } from "@/lib/prisma";

const email = process.argv[2]?.trim().toLowerCase();
const name = process.argv[3]?.trim();

async function main() {
  if (!email || !z.email().safeParse(email).success || !name) {
    throw new Error('Usage: npm run create-account -- <email> "<Full name>"');
  }
  const existing = await prisma.user.findFirst({ where: { email }, select: { id: true } });
  if (existing) throw new Error(`${email} already has an account: nothing created.`);

  // 18 random bytes: 24 characters, letters, digits, "-" and "_".
  const password = randomBytes(18).toString("base64url");
  await prisma.$transaction(async (tx) => {
    const user = await tx.user.create({
      // Marked verified: created by the operator for an address of the agency's own domain.
      data: { email, name, emailVerified: true, role: "CLIENT" },
      select: { id: true },
    });
    await tx.account.create({
      data: {
        userId: user.id,
        accountId: user.id,
        providerId: "credential",
        password: await hashPassword(password),
      },
    });
    await tx.auditLog.create({
      data: {
        actorId: null,
        actorName: "Server console (create-account)",
        action: "user.create",
        targetType: "user",
        targetId: user.id,
        details: { createdFrom: "console" },
      },
    });
  });
  console.log(`Account created: ${email}`);
  console.log(`Temporary password (shown once, change it at the first sign-in): ${password}`);
}

main()
  .catch((e: unknown) => {
    console.error("create-account failed:", e instanceof Error ? e.message : e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
