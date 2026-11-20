"use server";

import { prisma } from "@/lib/prisma";
import { refresh } from "next/cache";
import { z } from "zod";
import type { BookingFormState } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import type { DriverFormState } from "@/app/[locale]/account/documents/actions";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { PERIOD_PARAMS } from "@/lib/booking-link";
import { agencyDay } from "@/lib/driver";
import { parseDriverForm } from "@/lib/driver-form";
import { parseRentalSearch } from "@/lib/rental-search";
import { readTermsAcceptance } from "@/lib/terms";
import { getCurrentTerms, getLegalInfo } from "@/server/legal-documents";
import { createClientAccount, getClient } from "@/server/agency-clients";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { createBooking } from "@/server/bookings";
import { sendEmailAfterResponse } from "@/server/email";
import { bookingReceivedEmail, emailLocale } from "@/server/email-templates";
import { saveDriverDetails } from "@/server/users";

// Bookings taken by the agency (counter, phone). Admin only: each action checks the role itself.

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** Bound to the page locale, which is also the language of the customer's emails. */
export async function createClientAction(pageLocale: string, formData: FormData) {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const locale = toLocale(pageLocale);
  const email = String(formData.get("email") ?? "");
  const created = await createClientAccount(
    { name: String(formData.get("name") ?? ""), email },
    locale,
  );
  if (created?.id) {
    await logAudit(admin, { action: "user.create", targetType: "user", targetId: created.id });
  }
  return redirect({
    href: {
      pathname: "/admin/bookings/new",
      query: { email: created?.email ?? email, ...(created ? {} : { invalid: "1" }) },
    },
    locale,
  });
}

/** Bound to the customer in the page. A licence change resets its verification, as usual. */
export async function saveClientDriverAction(
  userId: string,
  _prev: DriverFormState,
  formData: FormData,
): Promise<DriverFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(userId)) throw new Error("Invalid customer id"); // bound by the page: never typed
  // A customer's file only: never a staff member's (or the owner's) identity and licence.
  const customer = await prisma.user.findFirst({
    where: { id: userId, role: "CLIENT", deletedAt: null },
    select: { id: true },
  });
  if (!customer) throw new Error("Not a customer");
  const input = parseDriverForm(formData, agencyDay(new Date()));
  if (!input.ok) return { error: input.error };
  const { licenseChanged } = await saveDriverDetails(userId, input.value);
  // Never the values: no licence data in the log.
  await logAudit(admin, {
    action: "driver.update",
    targetType: "user",
    targetId: userId,
    details: { licenseChanged },
  });
  refresh();
  return { saved: true };
}

/**
 * The agency books for a customer. Same rules as an online order (createBooking): price from the
 * database, driver checks, availability. The box records that the customer accepted the terms,
 * in the name of the staff member; the contract says so. The contract and the emails are in the
 * customer's language, not the staff member's.
 */
export async function createAgencyBookingAction(
  userId: string,
  vehicleId: string,
  pageLocale: string,
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  if (!isId(userId)) return { error: "invalidForm" };
  const client = await getClient(userId);
  if (!client) return { error: "invalidForm" };

  const now = new Date();
  const field = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : undefined;
  };
  const search = parseRentalSearch(
    Object.fromEntries(PERIOD_PARAMS.map((key) => [key, field(key)])),
    now,
  );
  if (search.kind === "none") return { error: "invalidForm" };
  if (search.kind === "invalid") {
    return { error: search.error === "startInPast" ? "startInPast" : "invalidDates" };
  }
  const terms = readTermsAcceptance(formData, now, (await getCurrentTerms()).version);
  if (!terms) return { error: "termsRequired" };
  const expectedTotalCents = Number(field("expectedTotalCents"));
  if (!Number.isInteger(expectedTotalCents)) return { error: "invalidForm" };

  const locale = emailLocale(client.locale);
  const result = await createBooking(
    userId,
    vehicleId,
    { start: search.start, end: search.end },
    expectedTotalCents,
    { ...terms, createdByStaffName: admin.name },
    locale,
    now,
  );
  if (!result.ok) return { error: result.error };

  const { user: customer, ...booking } = result.booking;
  await logAudit(admin, {
    action: "booking.create",
    targetType: "booking",
    targetId: booking.id,
    details: { reference: booking.reference },
  });
  const seller = await getLegalInfo();
  sendEmailAfterResponse(
    bookingReceivedEmail(customer.email, locale, customer.name, booking, seller),
  );
  return redirect({ href: `/admin/bookings/${booking.id}`, locale: toLocale(pageLocale) });
}
