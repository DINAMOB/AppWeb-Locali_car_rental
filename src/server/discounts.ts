import "server-only";
import {
  discountsForVehicle,
  type DiscountError,
  type DiscountInput,
  type DiscountRule,
} from "@/lib/discount";
import { prisma } from "@/lib/prisma";
import type { VehicleCategory } from "@/lib/rental-search";

/**
 * Discounts a rental can still get. `userId` comes from the session, null for a visitor: this
 * query is what keeps a discount reserved for one customer away from everyone else, including
 * their browser. Pricing fields only: the staff name stays in the back office.
 */
export function listActiveDiscounts(userId: string | null, now: Date): Promise<DiscountRule[]> {
  return prisma.discount.findMany({
    where: {
      active: true,
      AND: [
        { OR: [{ endsAt: null }, { endsAt: { gt: now } }] },
        { OR: [{ userId: null }, ...(userId ? [{ userId }] : [])] },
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
    },
    orderBy: { percent: "desc" },
  });
}

export async function listVehicleDiscounts(
  vehicle: { id: string; category: VehicleCategory },
  userId: string | null,
  now: Date,
) {
  return discountsForVehicle(await listActiveDiscounts(userId, now), vehicle);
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
  const { id } = await prisma.discount.create({
    data: { ...input, userId, createdById: adminId },
    select: { id: true },
  });
  return { ok: true, id };
}

/** Past bookings keep their amounts: they are copied on the booking. False if it no longer exists. */
export async function setDiscountActive(id: string, active: boolean) {
  const { count } = await prisma.discount.updateMany({ where: { id }, data: { active } });
  return count === 1;
}
