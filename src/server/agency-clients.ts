import "server-only";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { auth } from "@/lib/auth";
import type { Locale } from "@/i18n/routing";
import { noEmailAddress, PAPER_RENTALS_EMAIL } from "@/lib/client-email";
import { isValidPhone } from "@/lib/driver-form";
import { prisma } from "@/lib/prisma";
import { userIdsByPhone } from "./users";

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
    where: { email: { equals: email, mode: "insensitive" }, role: "CLIENT", deletedAt: null },
    select: clientFields,
  });
}

/** A few customers whose name or phone contains `q` (customers without an email, D28). */
export async function findClients(q: string) {
  const query = q.trim();
  if (query.length < 2) return [];
  const byPhone = await userIdsByPhone(query);
  return prisma.user.findMany({
    where: {
      role: "CLIENT",
      deletedAt: null,
      OR: [{ name: { contains: query, mode: "insensitive" } }, { id: { in: byPhone } }],
    },
    orderBy: { name: "asc" },
    take: 10,
    select: { id: true, name: true, email: true, phone: true },
  });
}

export function getClient(userId: string) {
  return prisma.user.findFirst({
    where: { id: userId, role: "CLIENT", deletedAt: null },
    select: clientFields,
  });
}

const newClient = z.object({
  name: z.string().trim().min(1).max(100),
  // Empty: a customer without an email (paper booking), who gets a placeholder address.
  email: z.union([z.email(), z.literal("")]),
  // Empty, or the same formats as the customer's driver details (lib/driver-form.ts).
  phone: z
    .string()
    .trim()
    .max(30)
    .transform((v) => v.replace(/\s+/g, " "))
    .refine((v) => v === "" || isValidPhone(v)),
});

/**
 * Creates the account of a customer who has none. No password: the email sent here lets them
 * choose one (Better Auth creates the sign-in when the reset link is used), so staff never
 * knows it. Without an email (paper booking), the customer is a file the agency keeps, with no
 * sign-in. Null for an invalid form. An address already taken is fine: the page finds that
 * customer, and nothing is sent.
 */
export async function createClientAccount(
  input: { name: string; email: string; phone?: string },
  locale: Locale,
): Promise<{ id: string | null; email: string } | null> {
  const parsed = newClient.safeParse({
    ...input,
    email: input.email.trim().toLowerCase(),
    phone: input.phone ?? "",
  });
  if (!parsed.success) return null;
  const { name, phone } = parsed.data;
  // No email: no online account to open, nothing is ever sent (sendEmail skips .invalid).
  const id = randomUUID();
  const email = parsed.data.email || noEmailAddress(id);
  try {
    await prisma.user.create({
      data: { id, name, email, locale, phone: phone || null },
      select: { id: true },
    });
    if (parsed.data.email) {
      await auth.api.requestPasswordReset({
        body: { email, redirectTo: `/${locale}/reset-password` },
      });
    }
    return { id, email };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { id: null, email };
    }
    throw e;
  }
}

/**
 * The customer of every rental already under way (D28): one file without email or sign-in,
 * made the first time. `name` is used only then.
 */
export async function paperRentalsClient(name: string, locale: Locale): Promise<string> {
  const user = await prisma.user.upsert({
    where: { email: PAPER_RENTALS_EMAIL },
    update: {},
    create: { name, email: PAPER_RENTALS_EMAIL, locale },
    select: { id: true },
  });
  return user.id;
}
