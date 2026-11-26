import "server-only";
import {
  discountsForVehicle,
  type DiscountError,
  type DiscountInput,
  type DiscountRule,
} from "@/lib/discount";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import type { VehicleCategory } from "@/lib/rental-search";

/**
 * Discounts a rental can still get. `userId` comes from the session, null for a visitor: this
 * query is what keeps a discount reserved for one customer away from everyone else, including
 * their browser. Pricing fields only: the staff name stays in the back office.
 * `code`: the promo code the customer typed (normalizeDiscountCode); a discount with a code is
 * only listed with that exact code, so codes never reach a browser that did not type them.
 */
export async function listActiveDiscounts(
  userId: string | null,
  now: Date,
  code: string | null = null,
): Promise<DiscountRule[]> {
  const rows = await prisma.discount.findMany({
    where: {
      active: true,
      AND: [
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        { OR: [{ userId: null }, ...(userId ? [{ userId }] : [])] },
        { OR: [{ code: null }, ...(code ? [{ code }] : [])] },
      ],
    },
    select: {
      id: true,
      percent: true,
      minDays: true,
      maxDays: true,
      userId: true,
      vehicleId: true,
      category: true,
      startsAt: true,
      endsAt: true,
      weekdays: true,
      days: true,
      code: true,
    },
    orderBy: { percent: "desc" },
  });
  // Exact days come back as midnight UTC (@db.Date): compared as agency calendar days.
  return rows.map((r) => ({ ...r, days: r.days.map((d) => d.toISOString().slice(0, 10)) }));
}

export async function listVehicleDiscounts(
  vehicle: { id: string; category: VehicleCategory },
  userId: string | null,
  now: Date,
  code: string | null = null,
) {
  return discountsForVehicle(await listActiveDiscounts(userId, now, code), vehicle);
}

/** Back office list (caller has run requireAdmin()), with how many bookings each one got. */
export function listAllDiscounts() {
  return prisma.discount.findMany({
    include: {
      vehicle: { select: { brand: true, model: true, plate: true } },
      user: {
        select: {
          name: true,
          email: true,
          offersOptInAt: true,
          emailVerified: true,
          deletedAt: true,
        },
      },
      _count: { select: { bookings: { where: { status: { not: "CANCELLED" } } } } },
    },
    orderBy: [{ active: "desc" }, { createdAt: "desc" }],
  });
}

export async function createDiscount(
  adminId: string,
  { clientEmail, ...input }: DiscountInput,
): Promise<{ ok: true; id: string } | { ok: false; error: DiscountError }> {
  let userId: string | null = null;
  if (clientEmail) {
    const client = await prisma.user.findFirst({
      where: { email: { equals: clientEmail, mode: "insensitive" }, deletedAt: null },
      select: { id: true },
    });
    if (!client) return { ok: false, error: "clientNotFound" };
    userId = client.id;
  }
  if (input.code) {
    const taken = await prisma.discount.findUnique({
      where: { code: input.code },
      select: { id: true },
    });
    if (taken) return { ok: false, error: "codeTaken" };
  }
  try {
    const { id } = await prisma.discount.create({
      data: {
        ...input,
        days: input.days.map((d) => new Date(`${d}T00:00:00Z`)),
        userId,
        createdById: adminId,
      },
      select: { id: true },
    });
    return { ok: true, id };
  } catch (e) {
    // Two staff members picking the same code at the same moment: the unique index decides.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { ok: false, error: "codeTaken" };
    }
    throw e;
  }
}

/** Past bookings keep their amounts: they are copied on the booking. False if it no longer exists. */
export async function setDiscountActive(id: string, active: boolean) {
  const { count } = await prisma.discount.updateMany({ where: { id }, data: { active } });
  return count === 1;
}
