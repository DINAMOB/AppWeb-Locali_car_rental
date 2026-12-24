import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { holdsGrant, type SpecialGrant } from "@/lib/special-grants";
import { checkRoleChange, type RoleChangeError } from "./roles";

// What only the developer may do to someone else's account (requireDeveloper in the caller):
// correct a name or an address, send a "choose a new password" link, turn off two-factor for
// someone who lost their phone, sign them out everywhere. Never on a developer account or on
// one's own (checkRoleChange).

export type AccountControlError = RoleChangeError | "emailTaken" | "invalidForm";
type Result<T = object> = ({ ok: true } & T) | { ok: false; error: AccountControlError };

async function target(actorId: string, userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, deletedAt: true, role: true, name: true, email: true, locale: true },
  });
  return { user, error: checkRoleChange(actorId, user, true) };
}

/** New name and email. The email is taken as verified: the developer vouches for it. */
export async function updateAccountIdentity(
  actorId: string,
  userId: string,
  name: string,
  email: string,
): Promise<Result<{ fields: string[] }>> {
  const { user, error } = await target(actorId, userId);
  if (error || !user) return { ok: false, error: error ?? "unknownUser" };
  const fields = [
    ...(name !== user.name ? ["name"] : []),
    ...(email !== user.email ? ["email"] : []),
  ];
  if (fields.length === 0) return { ok: true, fields };
  try {
    await prisma.user.update({
      where: { id: userId },
      data: { name, email, ...(email !== user.email ? { emailVerified: true } : {}) },
    });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "emailTaken" };
    }
    throw e;
  }
  return { ok: true, fields };
}

/** Emails a "choose a new password" link (valid 1 h). The password itself is never seen. */
export async function sendPasswordResetLink(actorId: string, userId: string): Promise<Result> {
  const { user, error } = await target(actorId, userId);
  if (error || !user) return { ok: false, error: error ?? "unknownUser" };
  const locale = user.locale === "en" ? "en" : "fr";
  await auth.api.requestPasswordReset({
    body: { email: user.email, redirectTo: `/${locale}/reset-password` },
  });
  return { ok: true };
}

/**
 * Two-factor off (lost phone) and every session closed: at the next sign-in with the password,
 * an admin is asked to set it up again before reaching the back office (requireAdmin). Passkeys
 * go too: one kept on the lost phone would still open the back office without a code.
 */
export async function resetTwoFactor(actorId: string, userId: string): Promise<Result> {
  const { user, error } = await target(actorId, userId);
  if (error || !user) return { ok: false, error: error ?? "unknownUser" };
  await prisma.$transaction([
    prisma.twoFactor.deleteMany({ where: { userId } }),
    prisma.passkey.deleteMany({ where: { userId } }),
    prisma.user.update({ where: { id: userId }, data: { twoFactorEnabled: false } }),
    prisma.session.deleteMany({ where: { userId } }),
  ]);
  return { ok: true };
}

/**
 * Second factor optional (or required again) for an admin in production (D29). The developer's
 * call: the account stays signed in; it may still turn its own second factor on.
 */
export async function setTwoFactorOptional(
  actorId: string,
  userId: string,
  optional: boolean,
): Promise<Result> {
  const { user, error } = await target(actorId, userId);
  if (error || !user) return { ok: false, error: error ?? "unknownUser" };
  await prisma.user.update({ where: { id: userId }, data: { twoFactorOptional: optional } });
  return { ok: true };
}

/** Signs the account out on every device (lost phone, shared computer, departure). */
export async function revokeAllSessions(actorId: string, userId: string): Promise<Result> {
  const { user, error } = await target(actorId, userId);
  if (error || !user) return { ok: false, error: error ?? "unknownUser" };
  await prisma.session.deleteMany({ where: { userId } });
  return { ok: true };
}

/**
 * Gives (or takes back) a special right to a team member (D64). The developer's call; never to a
 * customer (it would open nothing, holdsGrant).
 */
export async function setSpecialGrant(
  actorId: string,
  userId: string,
  grant: SpecialGrant,
  on: boolean,
): Promise<Result> {
  const { user, error } = await target(actorId, userId);
  if (error || !user) return { ok: false, error: error ?? "unknownUser" };
  if (user.role !== "ADMIN" && user.role !== "OWNER") return { ok: false, error: "invalidForm" };
  const stored = await prisma.user.findUniqueOrThrow({
    where: { id: userId },
    select: { specialGrants: true },
  });
  const grants = new Set(stored.specialGrants);
  if (on) grants.add(grant);
  else grants.delete(grant);
  await prisma.user.update({ where: { id: userId }, data: { specialGrants: [...grants] } });
  return { ok: true };
}

/** Whether this account holds the grant now, read from the database (never from the session). */
export async function hasSpecialGrant(userId: string, grant: SpecialGrant): Promise<boolean> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { role: true, specialGrants: true, deletedAt: true },
  });
  return !!user && !user.deletedAt && holdsGrant(user, grant);
}
