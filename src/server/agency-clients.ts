import "server-only";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import type { Locale } from "@/i18n/routing";
import { prisma } from "@/lib/prisma";

// Customers the agency deals with directly (counter, phone). Callers have run requireAdmin().

const clientFields = {
  id: true,
  name: true,
  email: true,
  locale: true,
  phone: true,
  birthDate: true,
  addressLine: true,
  postalCode: true,
  city: true,
  country: true,
  licenseNumber: true,
  idDocumentNumber: true,
  licenseIssuedOn: true,
  licenseExpiresOn: true,
} as const;

/** Exact address only, archived accounts excluded. Null if there is no such customer. */
export function findClientByEmail(email: string) {
  return prisma.user.findFirst({
    where: { email: { equals: email, mode: "insensitive" }, deletedAt: null },
    select: clientFields,
  });
}

export function getClient(userId: string) {
  return prisma.user.findFirst({ where: { id: userId, deletedAt: null }, select: clientFields });
}

const newClient = z.object({ name: z.string().trim().min(1).max(100), email: z.email() });

/**
 * Creates the account of a customer who has none. No password: the email sent here lets them
 * choose one (Better Auth creates the sign-in when the reset link is used), so staff never
 * knows it. Null for an invalid form. An address already taken is fine: the page finds that
 * customer, and nothing is sent.
 */
export async function createClientAccount(
  input: { name: string; email: string },
  locale: Locale,
): Promise<{ id: string | null; email: string } | null> {
  const parsed = newClient.safeParse({ ...input, email: input.email.trim().toLowerCase() });
  if (!parsed.success) return null;
  const { name, email } = parsed.data;
  try {
    const { id } = await prisma.user.create({
      data: { name, email, locale },
      select: { id: true },
    });
    await auth.api.requestPasswordReset({
      body: { email, redirectTo: `/${locale}/reset-password` },
    });
    return { id, email };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { id: null, email };
    }
    throw e;
  }
}
