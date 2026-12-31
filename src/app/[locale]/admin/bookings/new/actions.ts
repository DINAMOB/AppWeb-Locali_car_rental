"use server";

import { prisma } from "@/lib/prisma";
import { FIRST_NAME_FIELD, joinPersonName, LAST_NAME_FIELD } from "@/lib/person-name";
import { refresh } from "next/cache";
import { z } from "zod";
import type { BookingFormState } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import type { DriverFormState } from "@/app/[locale]/account/documents/actions";
import type { ClientStepState } from "@/components/admin/booking-client-forms";
import { STEP_PARAM } from "@/lib/agency-steps";
import { getTranslations } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { routing, toLocale } from "@/i18n/routing";
import { RATE_NOTE_FIELD, RATE_PARAM, readNegotiatedRate } from "@/lib/agency-rate";
import { PERIOD_PARAMS } from "@/lib/booking-link";
import { PLACE_FIELDS, readPlaces } from "@/lib/rental-places";
import { DELIVERY_FEE_FIELD, DELIVERY_QUOTED_FIELD } from "@/lib/delivery-fee";
import { OPTION_FIELD, readOptionIds } from "@/lib/rental-options";
import { resolveDelivery } from "@/server/delivery";
import {
  ORDER_NUMBER_FIELD,
  PARTNER_PARAM,
  PLATE_FIELD,
  readOrderNumber,
  readPlate,
  REPAIR_ORDER_FIELD,
} from "@/lib/service-partner";
import { agencyDay } from "@/lib/driver";
import { parseDriverForm, parseIdentityForm, parseLicenseForm } from "@/lib/driver-form";
import {
  checkPaperPeriod,
  PAPER_PARAM,
  parsePaperReadings,
  type PaperReadings,
} from "@/lib/paper-booking";
import { agencyEarliestStart, parseOpenStart, parseRentalSearch } from "@/lib/rental-search";
import { readTermsAcceptance } from "@/lib/terms";
import { getCurrentTerms, getLegalInfo } from "@/server/legal-documents";
import { PAPER_RENTALS_EMAIL } from "@/lib/client-email";
import { createClientAccount, getClient, paperRentalsClient } from "@/server/agency-clients";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { sendPartnerInvoice, sendSignLink, signForAgency } from "@/server/booking-documents";
import { keepOrderScan } from "@/server/sav";
import { createBooking } from "@/server/bookings";
import { sendEmailAfterResponse } from "@/server/email";
import { bookingReceivedEmail, emailLocale } from "@/server/email-templates";
import { saveDriverDetails } from "@/server/users";
import type { AdminFormState } from "@/lib/admin-action";
import { clearCustomerDraft, deleteBookingDraft, saveBookingDraft } from "@/server/booking-drafts";

// Bookings taken by the agency (counter, phone). Admin only: each action checks the role itself.

const isId = (v: unknown) => z.uuid().safeParse(v).success;

/** The steps with one more answer, opened on `step`. The page reads and checks each parameter. */
function stepsHref(query: string, clientId: string, step: number) {
  const params = new URLSearchParams(query);
  params.delete("q");
  params.set("client", clientId);
  params.set(STEP_PARAM, String(step));
  return `/admin/bookings/new?${params.toString()}`;
}

/** A customer's file only: never a staff member's (or the owner's) identity and licence. */
async function customerToFill(userId: string) {
  if (!isId(userId)) throw new Error("Invalid customer id"); // bound by the page: never typed
  const customer = await prisma.user.findFirst({
    where: {
      id: userId,
      role: "CLIENT",
      deletedAt: null,
      // Shared by every paper rental (D28): a driver typed here would be on all their contracts.
      email: { not: PAPER_RENTALS_EMAIL },
    },
    select: { id: true, birthDate: true },
  });
  if (!customer) throw new Error("Not a customer");
  return customer;
}

/**
 * Step 1 (D70): who the customer is. New (`userId` null): the account is created with it, its
 * e-mails in the page's language. Bound to the page's query, so the car and the dates already
 * chosen are kept. Then the licence.
 */
export async function saveClientIdentityAction(
  userId: string | null,
  pageLocale: string,
  query: string,
  _prev: ClientStepState,
  formData: FormData,
): Promise<ClientStepState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const locale = toLocale(pageLocale);
  // Everything checked before the account is created: no half-made customer.
  const input = parseIdentityForm(formData, agencyDay(new Date()));
  if (!input.ok) return { error: input.error };
  let id = userId && (await customerToFill(userId)).id;
  if (!id) {
    const created = await createClientAccount(
      {
        name: joinPersonName(
          String(formData.get(FIRST_NAME_FIELD) ?? ""),
          String(formData.get(LAST_NAME_FIELD) ?? ""),
        ),
        email: String(formData.get("email") ?? ""),
        phone: input.value.phone,
      },
      locale,
    );
    if (!created) return { error: "invalidClient" };
    if (!created.id) {
      // Address already taken: the search finds that customer, whose details are not overwritten.
      const params = new URLSearchParams(query);
      params.delete("client");
      params.set("q", created.email);
      return redirect({ href: `/admin/bookings/new?${params.toString()}`, locale });
    }
    id = created.id;
    await logAudit(admin, { action: "user.create", targetType: "user", targetId: id });
  }
  const { licenseChanged } = await saveDriverDetails(id, input.value);
  await logAudit(admin, {
    action: "driver.update",
    targetType: "user",
    targetId: id,
    details: { licenseChanged },
  });
  return redirect({ href: stepsHref(query, id, 2), locale });
}

/** Step 2 (D70): the customer's licence. Then the car and the dates. */
export async function saveClientLicenseAction(
  userId: string,
  pageLocale: string,
  query: string,
  _prev: ClientStepState,
  formData: FormData,
): Promise<ClientStepState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const customer = await customerToFill(userId);
  if (!customer.birthDate) return { error: "invalidBirthDate" };
  const input = parseLicenseForm(formData, customer.birthDate, agencyDay(new Date()));
  if (!input.ok) return { error: input.error };
  const { licenseChanged } = await saveDriverDetails(userId, input.value);
  // Never the values: no licence data in the log.
  await logAudit(admin, {
    action: "driver.update",
    targetType: "user",
    targetId: userId,
    details: { licenseChanged },
  });
  return redirect({ href: stepsHref(query, userId, 3), locale: toLocale(pageLocale) });
}

/**
 * A rental already under way (D28): only the car and its dates (owner request 2026-12-24), to
 * record which cars are out. No customer to find (the shared file of paper rentals), no driver
 * details, no readings, no terms box (signed on paper), no price shown. Same createBooking as
 * every booking: vehicle lock, overlap constraint.
 */
export async function createPaperRentalAction(
  pageLocale: string,
  _prev: BookingFormState,
  formData: FormData,
): Promise<BookingFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  const locale = toLocale(pageLocale);
  const now = new Date();
  const field = (key: string) => {
    const value = formData.get(key);
    return typeof value === "string" ? value : undefined;
  };
  const vehicleId = field("vehicle") ?? "";
  if (!isId(vehicleId)) return { error: "vehicleNotFound" };
  // After-sales courtesy car already out (D34): its return may not be known yet (D42, owner
  // request 2026-12-24). Its order form may come later: it then waits in the SAV tab (D40).
  const sav = field(PARTNER_PARAM) === "1";
  const periodParams = Object.fromEntries(PERIOD_PARAMS.map((key) => [key, field(key)]));
  const search =
    sav && !field("end")
      ? parseOpenStart(periodParams, new Date(0))
      : parseRentalSearch(periodParams, new Date(0));
  if (search.kind !== "valid" && search.kind !== "open") return { error: "invalidDates" };
  const end = search.kind === "open" ? null : search.end;
  const period = checkPaperPeriod(search.start, end, now);
  if (!period.ok) return { error: period.error };
  const readings = parsePaperReadings(formData, period.stage);
  if (!readings.ok) return { error: readings.error };
  const clientId = await paperRentalsClient(
    (await getTranslations({ locale, namespace: "AgencyBooking" }))("paperDefaultName"),
    locale,
  );
  const result = await createBooking(
    clientId,
    vehicleId,
    { start: search.start, end },
    0,
    {
      termsVersion: (await getCurrentTerms()).version,
      termsAcceptedAt: now,
      createdByStaffName: admin.name,
      paper: { readings: readings.value, staffId: admin.id },
      ...(sav && {
        partner: {
          orderNumber: readOrderNumber(field(ORDER_NUMBER_FIELD)),
          plate: readPlate(field(PLATE_FIELD)),
          repairOrder: readOrderNumber(field(REPAIR_ORDER_FIELD)),
        },
      }),
    },
    locale,
    now,
  );
  if (!result.ok) return { error: result.error };
  await logAudit(admin, {
    action: "booking.create",
    targetType: "booking",
    targetId: result.booking.id,
    details: { reference: result.booking.reference, paper: true, ...(sav && { partner: true }) },
  });
  // The photo of the order form, kept with the booking. No contract sent: signed on paper.
  if (sav) await keepOrderScan(admin, result.booking.id, formData);
  // Already back with its order form: invoiced, so sent to the partner as at a reception (D40).
  if (sav && period.stage === "finished") {
    await sendPartnerInvoice(result.booking.id, routing.defaultLocale);
  }
  return redirect({ href: `/admin/bookings/${result.booking.id}`, locale });
}

/** Bound to the customer in the page. A licence change resets its verification, as usual. */
export async function saveClientDriverAction(
  userId: string,
  _prev: DriverFormState,
  formData: FormData,
): Promise<DriverFormState> {
  const { user: admin } = await requireAdmin("BOOKINGS");
  await customerToFill(userId);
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
  // Paper rental (D28): the departure is in the past by definition; createBooking checks it.
  const paper = field(PAPER_PARAM) === "1";
  // After-sales courtesy car (D34): the partner pays at its rate. Its order form (number and
  // plate of the customer's car) may come later: the booking waits PENDING until then (D40).
  const sav = !paper && field(PARTNER_PARAM) === "1";
  const periodParams = Object.fromEntries(PERIOD_PARAMS.map((key) => [key, field(key)]));
  // Courtesy car with no return date typed: open-ended until its reception (meeting 2026-12-04).
  const search =
    sav && !field("end")
      ? parseOpenStart(periodParams, agencyEarliestStart(now))
      : parseRentalSearch(periodParams, paper ? new Date(0) : agencyEarliestStart(now));
  if (search.kind === "none") return { error: "invalidForm" };
  if (search.kind === "invalid") {
    return { error: search.error === "startInPast" ? "startInPast" : "invalidDates" };
  }
  const end = search.kind === "open" ? null : search.end;
  let readings: PaperReadings | null = null;
  if (paper && search.kind === "valid") {
    const period = checkPaperPeriod(search.start, search.end, now);
    if (!period.ok) return { error: period.error };
    const parsed = parsePaperReadings(formData, period.stage);
    if (!parsed.ok) return { error: parsed.error };
    readings = parsed.value;
  }
  const terms = readTermsAcceptance(formData, now, (await getCurrentTerms()).version);
  if (!terms) return { error: "termsRequired" };
  const expectedTotalCents = Number(field("expectedTotalCents"));
  if (!Number.isInteger(expectedTotalCents)) return { error: "invalidForm" };
  // A rate agreed for this booking only: compared with the car's rate read now.
  const car = isId(vehicleId)
    ? await prisma.vehicle.findUnique({
        where: { id: vehicleId },
        select: { dailyRateCents: true },
      })
    : null;
  if (!car) return { error: "vehicleNotFound" };
  const negotiated = readNegotiatedRate(
    field(RATE_PARAM),
    field(RATE_NOTE_FIELD),
    car.dailyRateCents,
  );
  if (!negotiated.ok) return { error: negotiated.error };
  const orderNumber = sav ? readOrderNumber(field(ORDER_NUMBER_FIELD)) : null;
  const plate = sav ? readPlate(field(PLATE_FIELD)) : null;
  const repairOrder = sav ? readOrderNumber(field(REPAIR_ORDER_FIELD)) : null;
  // Delivery or collection elsewhere than the agency, frozen on the contract.
  const places = readPlaces(field(PLACE_FIELDS.pickup), field(PLACE_FIELDS.dropoff));
  // Their price (D38): road distance and flat fee, or the amount staff typed. The amount the
  // summary quoted stands if the distance cannot be measured again now (IGN down).
  const delivery = await resolveDelivery(
    places,
    field(DELIVERY_FEE_FIELD),
    field(DELIVERY_QUOTED_FIELD),
    // Night trips at the night prices (owner request 2026-12-24).
    { start: search.start, end },
  );
  if (!delivery.ok) return { error: "invalidDeliveryFee" };

  const locale = emailLocale(client.locale);
  const result = await createBooking(
    userId,
    vehicleId,
    { start: search.start, end },
    expectedTotalCents,
    {
      ...terms,
      createdByStaffName: admin.name,
      ...(readings && { paper: { readings, staffId: admin.id } }),
      ...(places && { places }),
      ...(delivery.delivery && { delivery: delivery.delivery }),
      // Options ticked (D47): ids only, priced by createBooking. Never on a courtesy car.
      ...(!sav && {
        optionIds: readOptionIds(
          formData.getAll(OPTION_FIELD).filter((v): v is string => typeof v === "string"),
        ),
      }),
      ...(sav
        ? { partner: { orderNumber, plate, repairOrder } }
        : negotiated.value && { negotiatedRate: negotiated.value }),
    },
    locale,
    now,
  );
  if (!result.ok) return { error: result.error };
  // Ordered: the draft kept for this customer (D55) has done its job.
  await clearCustomerDraft(userId);

  const { user: customer, ...booking } = result.booking;
  await logAudit(admin, {
    action: "booking.create",
    targetType: "booking",
    targetId: booking.id,
    details: {
      reference: booking.reference,
      ...(readings && { paper: true }),
      ...(sav && { partner: true }),
      // The amounts, never the reason typed (free text stays on the booking).
      ...(negotiated.value && {
        negotiatedRateCents: negotiated.value.dailyRateCents,
        vehicleRateCents: car.dailyRateCents,
      }),
    },
  });
  // Saved by the agency: signed for the agency at once with Locali's signature (owner request).
  // A paper rental is signed on paper.
  if (!readings) await signForAgency(booking.id, admin);
  // Courtesy car with its order form (D40): the contract goes to the customer now; the partner's
  // invoice at the reception of the car. Without it, the SAV tab waits for the order form.
  if (sav) {
    await keepOrderScan(admin, booking.id, formData);
    if (orderNumber && plate) await sendSignLink(booking.id);
  }
  // A paper rental: the customer already has the signed contract; no order confirmation.
  else if (!readings) {
    const seller = await getLegalInfo();
    sendEmailAfterResponse({
      ...bookingReceivedEmail(customer.email, locale, customer.name, booking, seller),
      bookingId: booking.id,
    });
    // No summary step (meeting of 2026-12-04): the contract signed for the agency goes to the
    // customer at once; signing on site stays offered on the booking file. No email: nothing.
    await sendSignLink(booking.id);
  }
  return redirect({ href: `/admin/bookings/${booking.id}`, locale: toLocale(pageLocale) });
}

/**
 * Keeps the steps as they are, to take them up later (D55). Bound to the page's query; the
 * server keeps only the booking parameters and checks the customer. Holds no car.
 */
export async function saveBookingDraftAction(query: string): Promise<AdminFormState> {
  const { user } = await requireAdmin("BOOKINGS");
  const result = await saveBookingDraft(user, query);
  return result.ok ? { done: true } : { error: result.error };
}

/** Throws a draft away (D55). */
export async function deleteBookingDraftAction(draftId: string): Promise<AdminFormState> {
  await requireAdmin("BOOKINGS");
  if (!isId(draftId)) return { error: "invalidForm" };
  await deleteBookingDraft(draftId);
  refresh();
  return { done: true };
}
