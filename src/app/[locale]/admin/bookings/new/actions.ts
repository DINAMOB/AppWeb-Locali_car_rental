"use server";

import { prisma } from "@/lib/prisma";
import { refresh } from "next/cache";
import { z } from "zod";
import type { BookingFormState } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import type { DriverFormState } from "@/app/[locale]/account/documents/actions";
import { redirect } from "@/i18n/navigation";
import { toLocale } from "@/i18n/routing";
import { RATE_NOTE_FIELD, RATE_PARAM, readNegotiatedRate } from "@/lib/agency-rate";
import { PERIOD_PARAMS } from "@/lib/booking-link";
import { PLACE_FIELDS, readPlaces } from "@/lib/rental-places";
import { DELIVERY_FEE_FIELD } from "@/lib/delivery-fee";
import { resolveDelivery } from "@/server/delivery";
import { ORDER_NUMBER_FIELD, PARTNER_PARAM, readOrderNumber } from "@/lib/service-partner";
import { partnerInvoiceEmail } from "@/server/email-templates";
import { getServicePartner } from "@/server/service-partner";
import { agencyDay } from "@/lib/driver";
import { parseDriverForm } from "@/lib/driver-form";
import {
  checkPaperPeriod,
  PAPER_PARAM,
  parsePaperReadings,
  type PaperReadings,
} from "@/lib/paper-booking";
import { parseRentalSearch } from "@/lib/rental-search";
import { readTermsAcceptance } from "@/lib/terms";
import { getCurrentTerms, getLegalInfo } from "@/server/legal-documents";
import { createClientAccount, getClient } from "@/server/agency-clients";
import { logAudit } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { getContract, signatureContext, signContract } from "@/server/contracts";
import { getAgencySignature } from "@/server/site-settings";
import { headers } from "next/headers";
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
    {
      name: String(formData.get("name") ?? ""),
      email,
      phone: String(formData.get("phone") ?? ""),
    },
    locale,
  );
  if (created?.id) {
    await logAudit(admin, { action: "user.create", targetType: "user", targetId: created.id });
  }
  // New customer: open their file. Address already taken: the search finds that customer.
  const query = created?.id
    ? { client: created.id }
    : created
      ? { q: created.email }
      : { q: String(formData.get("q") ?? email), invalid: "1" };
  return redirect({ href: { pathname: "/admin/bookings/new", query }, locale });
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
  // Paper rental (D28): the departure is in the past by definition; createBooking checks it.
  const paper = field(PAPER_PARAM) === "1";
  const search = parseRentalSearch(
    Object.fromEntries(PERIOD_PARAMS.map((key) => [key, field(key)])),
    paper ? new Date(0) : now,
  );
  if (search.kind === "none") return { error: "invalidForm" };
  if (search.kind === "invalid") {
    return { error: search.error === "startInPast" ? "startInPast" : "invalidDates" };
  }
  let readings: PaperReadings | null = null;
  if (paper) {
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
  // After-sales courtesy car (D34): the partner pays at its rate, its order number is required.
  const sav = !paper && field(PARTNER_PARAM) === "1";
  const orderNumber = sav ? readOrderNumber(field(ORDER_NUMBER_FIELD)) : null;
  if (sav && !orderNumber) return { error: "orderNumberRequired" };
  // Delivery or collection elsewhere than the agency, frozen on the contract.
  const places = readPlaces(field(PLACE_FIELDS.pickup), field(PLACE_FIELDS.dropoff));
  // Their price (D38): road distance and flat fee, or the amount staff typed.
  const delivery = await resolveDelivery(places, field(DELIVERY_FEE_FIELD));
  if (!delivery.ok) return { error: "invalidDeliveryFee" };

  const locale = emailLocale(client.locale);
  const result = await createBooking(
    userId,
    vehicleId,
    { start: search.start, end: search.end },
    expectedTotalCents,
    {
      ...terms,
      createdByStaffName: admin.name,
      ...(readings && { paper: { readings, staffId: admin.id } }),
      ...(places && { places }),
      ...(delivery.delivery && { delivery: delivery.delivery }),
      ...(orderNumber
        ? { partner: { orderNumber } }
        : negotiated.value && { negotiatedRate: negotiated.value }),
    },
    locale,
    now,
  );
  if (!result.ok) return { error: result.error };

  const { user: customer, ...booking } = result.booking;
  await logAudit(admin, {
    action: "booking.create",
    targetType: "booking",
    targetId: booking.id,
    details: {
      reference: booking.reference,
      ...(readings && { paper: true }),
      ...(orderNumber && { partner: true }),
      // The amounts, never the reason typed (free text stays on the booking).
      ...(negotiated.value && {
        negotiatedRateCents: negotiated.value.dailyRateCents,
        vehicleRateCents: car.dailyRateCents,
      }),
    },
  });
  // Saved by the agency: signed for the agency at once with Locali's signature (owner request),
  // the customer's turn is offered on the summary. A paper rental is signed on paper.
  if (!readings) await signForAgency(booking.id, admin);
  // Courtesy car: the partner gets its invoice now (email n°2); the customer, the contract to
  // sign once the agency has signed it (email n°1, signContractForAgencyAction).
  if (orderNumber) {
    const partner = await getServicePartner();
    const invoice = await prisma.invoice.findFirst({
      where: { bookingId: booking.id, kind: "INVOICE", extensionId: null, voidedAt: null },
      select: { id: true, number: true, totalCents: true },
    });
    if (partner && invoice) {
      sendEmailAfterResponse(
        partnerInvoiceEmail(partner.billingEmail, toLocale(pageLocale), {
          partner: partner.companyName,
          invoice,
          orderNumber,
          reference: booking.reference,
          driver: customer.name,
        }),
      );
    }
  }
  // A paper rental: the customer already has the signed contract; no order confirmation.
  else if (!readings) {
    const seller = await getLegalInfo();
    sendEmailAfterResponse(
      bookingReceivedEmail(customer.email, locale, customer.name, booking, seller),
    );
  }
  // A page of its own for what was just booked, then the next step (owner request).
  return redirect({ href: `/admin/bookings/${booking.id}/recap`, locale: toLocale(pageLocale) });
}

/** Locali's signature on a contract just issued; nothing when the owner has not drawn it yet. */
async function signForAgency(bookingId: string, admin: { id: string; name: string }) {
  const [signature, file] = await Promise.all([getAgencySignature(), getContract(bookingId)]);
  if (!signature || !file?.canSign || !file.digest || file.signatures.agency) return;
  const result = await signContract(
    bookingId,
    { role: "AGENCY", signerId: admin.id, signerName: admin.name, drawing: signature.drawing },
    file.digest,
    signatureContext(await headers()),
    new Date(),
  );
  if (result === "signed") {
    await logAudit(admin, { action: "contract.sign", targetType: "booking", targetId: bookingId });
  }
}
