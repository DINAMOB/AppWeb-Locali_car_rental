import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { makeCustomer, makeVehicle, resetDatabase } from "@/test/db";
import {
  clearCustomerDraft,
  listBookingDrafts,
  purgeStaleDrafts,
  saveBookingDraft,
} from "./booking-drafts";

// Agency drafts (D55): one per customer, never holding the car.

let staff: { id: string; name: string };

beforeEach(async () => {
  await resetDatabase();
  const s = await makeCustomer();
  staff = { id: s.id, name: "Counter" };
});

afterAll(() => prisma.$disconnect());

describe("booking drafts", () => {
  it("keeps one draft per customer, replaced when saved again, cleared once ordered", async () => {
    const customer = await makeCustomer();
    const car = await makeVehicle();
    expect(await saveBookingDraft(staff, `client=${customer.id}&step=2`)).toEqual({ ok: true });
    expect(
      await saveBookingDraft(staff, `client=${customer.id}&vehicle=${car.id}&start=2027-01-05`),
    ).toEqual({ ok: true });

    const drafts = await listBookingDrafts(new Date());
    expect(drafts).toHaveLength(1);
    expect(drafts[0]!.query).toBe(`client=${customer.id}&vehicle=${car.id}&start=2027-01-05`);
    expect(drafts[0]!.vehicle).not.toBeNull();

    await clearCustomerDraft(customer.id);
    expect(await listBookingDrafts(new Date())).toHaveLength(0);
  });

  it("refuses an unknown customer and forgets an unknown car", async () => {
    const customer = await makeCustomer();
    expect(await saveBookingDraft(staff, "client=11111111-2222-4333-8444-555555555555")).toEqual({
      ok: false,
      error: "invalidForm",
    });
    await saveBookingDraft(
      staff,
      `client=${customer.id}&vehicle=66666666-7777-4888-9999-000000000000`,
    );
    const [draft] = await listBookingDrafts(new Date());
    expect(draft!.vehicle).toBeNull();
  });

  it("purges the drafts not saved again for 30 days", async () => {
    const customer = await makeCustomer();
    await saveBookingDraft(staff, `client=${customer.id}`);
    const later = new Date(Date.now() + 31 * 24 * 60 * 60 * 1000);
    expect(await listBookingDrafts(later)).toHaveLength(0);
    expect(await purgeStaleDrafts(later)).toBe(1);
    expect(await prisma.bookingDraft.count()).toBe(0);
  });
});
