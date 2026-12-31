import { getFormatter, getTranslations } from "next-intl/server";
import { OrderScanFields } from "@/components/admin/order-scan-fields";
import { BookingForm } from "@/components/booking-form";
import { Field } from "@/components/field";
import { FIELD_CONTROL, INFO_TERM, INFO_VALUE, LABEL } from "@/components/ui";
import type { BookingFormError } from "@/app/[locale]/(public)/book/[vehicleId]/actions";
import { MAX_RATE_NOTE_LENGTH, RATE_NOTE_FIELD } from "@/lib/agency-rate";
import { formatDateTimeRange } from "@/lib/date-format";
import {
  checkDriverEligibility,
  driverDepositCents,
  driverLimits,
  isLicenseTooRecent,
  isUnderAge,
} from "@/lib/driver";
import { formatCents } from "@/lib/money";
import { PAPER_FIELDS, type PaperStage } from "@/lib/paper-booking";
import { quoteRental } from "@/lib/rental-quote";
import { TERMS_FIELD } from "@/lib/terms";
import { listVehicleDiscounts } from "@/server/discounts";
import { getCurrentTerms } from "@/server/legal-documents";
import type { OfferedOption } from "@/server/rental-options";
import { Link } from "@/i18n/navigation";
import { knownEnd } from "@/lib/open-end";
import { holdState } from "@/lib/vehicle-state";
import {
  type getActiveVehicle,
  nextCommitment,
  type VehicleBlocker,
  vehicleBlockers,
} from "@/server/vehicles";
import { createAgencyBookingAction } from "../actions";
import type { Client } from "./client-step";
import { BOOKING_FORM_ERRORS, getBookingErrorText } from "./errors";

/** Step 3: the price as createBooking will compute it, then the order. */
export async function AgencySummary({
  client,
  vehicle,
  search,
  negotiatedRateCents,
  partner,
  delivery,
  options,
  period,
  paperStage,
  locale,
}: {
  /** Options ticked (D47): per day on top of the rental, never discounted. */
  options: OfferedOption[];
  /** Delivery and collection (D38): the fee, and each place with its distance (null: not checked). */
  delivery: {
    delivery: { feeCents: number; km: number | null; unverified: boolean } | null;
    checks: { place: string; km: number | null }[];
  } | null;
  client: Client;
  vehicle: NonNullable<Awaited<ReturnType<typeof getActiveVehicle>>>;
  /** end null: courtesy car lent without an end (SAV), priced at its reception. */
  search: { start: Date; end: Date | null };
  /** Rate agreed for this booking; null: the vehicle's rate and its discounts. */
  negotiatedRateCents: number | null;
  /** After-sales courtesy car (D34): the partner's rate, no discount, no deposit. */
  partner: { companyName: string; dailyRateCents: number } | null;
  period: Record<string, string>;
  /** Paper rental: still out, or already back. Null for an ordinary agency booking. */
  paperStage: PaperStage | null;
  locale: string;
}) {
  const [t, tb, tcommon, tState, tKind, format, errorText, blockers, next, discounts, terms] =
    await Promise.all([
      getTranslations("AgencyBooking"),
      getTranslations("Booking"),
      getTranslations("Common"),
      getTranslations("Admin.vehicleState"),
      getTranslations("Appointments.kind"),
      getFormatter(),
      getBookingErrorText(),
      // Why the car cannot go, said precisely (owner request): not "unavailable" alone.
      vehicleBlockers(vehicle.id, search, { history: paperStage === "finished" }),
      // A loan without an end holds the car until the next booking or appointment only.
      search.end ? null : nextCommitment(vehicle.id, search.start),
      listVehicleDiscounts(vehicle, client.id, new Date()),
      getCurrentTerms(),
    ]);
  // An agreed rate is the deal: no discount on top (createBooking prices it the same way).
  const agreedRate = partner?.dailyRateCents ?? negotiatedRateCents;
  // Open end (SAV): no days yet, the reception prices them (createBooking does the same).
  const dates = search.end ? { start: search.start, end: search.end } : null;
  const quote = !dates
    ? null
    : agreedRate === null
      ? quoteRental(vehicle, dates, discounts, options)
      : quoteRental({ ...vehicle, dailyRateCents: agreedRate }, dates, [], options);
  const free = blockers.length === 0;
  // The agency is told a driver is under the age, never refused for it (owner request 2026-12-10).
  // A paper rental (D28): driver details optional, nothing to check (createBooking alike).
  const driverError = paperStage
    ? null
    : checkDriverEligibility(client, dates ?? { start: search.start, end: search.start }, vehicle, {
        agency: true,
      });
  const underAge = !paperStage && !driverError && isUnderAge(client, search.start, vehicle);
  const recentLicense =
    !paperStage && !driverError && isLicenseTooRecent(client, search.start, vehicle);
  const range = (start: Date, end: Date | null) =>
    formatDateTimeRange(format, start, end ?? tcommon("openEnd"));
  const blockerText = (b: VehicleBlocker) => {
    switch (b.kind) {
      case "hold":
        return t("blocked.hold", { state: tState(holdState(b.hold)) });
      case "out":
        return t("blocked.out", { reference: b.reference });
      case "majorDamage":
        return t("blocked.majorDamage");
      case "booking":
        return t("blocked.booking", { reference: b.reference, period: range(b.start, b.end) });
      case "appointment":
        return t("blocked.appointment", {
          kind: tKind(b.appointment as never),
          period: range(b.start, knownEnd(b.end)),
        });
    }
  };
  // The delivery is on top of the rental, never discounted (createBooking adds it the same way).
  const total = (quote?.totalCents ?? 0) + (delivery?.delivery?.feeCents ?? 0);
  const rows = [
    { term: tb("vehicle"), value: `${vehicle.brand} ${vehicle.model} (${vehicle.plate})` },
    {
      term: t("period"),
      value: formatDateTimeRange(format, search.start, search.end ?? tcommon("openEnd")),
    },
    {
      term: tb("daysBilled"),
      value: quote ? tb("days", { days: quote.days }) : t("daysAtReturn"),
    },
    {
      term: tb("dailyRate"),
      value: partner
        ? t("savRate", {
            price: formatCents(format, partner.dailyRateCents),
            partner: partner.companyName,
          })
        : negotiatedRateCents === null
          ? formatCents(format, vehicle.dailyRateCents)
          : t("negotiatedRate", {
              price: formatCents(format, negotiatedRateCents),
              usual: formatCents(format, vehicle.dailyRateCents),
            }),
    },
    ...(quote?.discount
      ? [
          {
            term: tb("discount", { percent: quote.discount.percent }),
            value: formatCents(format, -quote.discount.amountCents),
          },
        ]
      : []),
    ...(quote?.options ?? []).map((o) => ({
      term: o.name,
      value: `${formatCents(format, o.totalCents)} (${
        o.unit === "RENTAL"
          ? tb("options.flatNote")
          : tb("options.perDay", {
              days: quote?.days ?? 0,
              amount: formatCents(format, o.dailyRateCents),
            })
      })`,
    })),
    ...(delivery?.delivery
      ? [
          {
            term: t("delivery.row"),
            value: formatCents(format, delivery.delivery.feeCents),
          },
        ]
      : []),
    {
      term: tb("deposit"),
      value: partner
        ? t("savNoDeposit")
        : formatCents(format, driverDepositCents(vehicle, client, search.start)),
    },
  ];
  const number = (name: string, label: string) => (
    <Field label={label}>
      <input
        name={name}
        required
        inputMode="numeric"
        pattern="[0-9]*"
        maxLength={7}
        className={FIELD_CONTROL}
      />
    </Field>
  );
  const fuel = (name: string, label: string) => (
    <Field label={label}>
      <select name={name} required defaultValue="" className={FIELD_CONTROL}>
        <option value="" disabled />
        {[8, 7, 6, 5, 4, 3, 2, 1, 0].map((n) => (
          <option key={n} value={n}>
            {t("fuelEighths", { n })}
          </option>
        ))}
      </select>
    </Field>
  );
  return (
    <div className="space-y-5">
      <dl className="border-t">
        {rows.map((r) => (
          <div key={r.term} className="flex flex-wrap justify-between gap-x-5 border-b py-3">
            <dt className={INFO_TERM}>{r.term}</dt>
            <dd className={INFO_VALUE}>{r.value}</dd>
          </div>
        ))}
        <div className="flex flex-wrap items-baseline justify-between gap-x-5 border-b py-4">
          <dt className={LABEL}>{tb("total")}</dt>
          <dd className="text-3xl tracking-tight tabular-nums">{formatCents(format, total)}</dd>
        </div>
      </dl>
      {delivery && delivery.checks.length > 0 && (
        <ul className="space-y-1 text-sm">
          {delivery.checks.map((c) => (
            <li key={c.place} className={c.km === null ? "text-danger" : "text-muted"}>
              {c.km === null
                ? t("delivery.unverified", { place: c.place })
                : t("delivery.distance", {
                    place: c.place,
                    km: format.number(Math.round(c.km * 10) / 10),
                  })}
            </li>
          ))}
        </ul>
      )}
      {!free && (
        <div role="alert" className="text-danger space-y-1">
          <p className="font-medium">{t("unavailable")}</p>
          <ul className="list-disc space-y-1 pl-5 text-sm">
            {blockers.map((b, i) => (
              <li key={i}>{blockerText(b)}</li>
            ))}
          </ul>
          <Link href={`/admin/vehicles/${vehicle.id}`} className="text-link text-sm underline">
            {t("blocked.openVehicle")}
          </Link>
        </div>
      )}
      {free && next && (
        <p className="text-warning font-medium">
          {t("holdUntil", {
            date: format.dateTime(next.at, { dateStyle: "medium", timeStyle: "short" }),
            what: next.reference ?? tKind(next.appointment as never),
          })}
        </p>
      )}
      {driverError && (
        <p role="alert" className="text-danger">
          {driverError === "profileIncomplete"
            ? t("driverIncompleteAlert")
            : errorText(driverError)}
        </p>
      )}
      {underAge && (
        <p className="text-warning font-medium">
          {t("underAge", { age: driverLimits(vehicle).age })}
        </p>
      )}
      {recentLicense && (
        <p className="text-warning font-medium">
          {t("recentLicense", { years: driverLimits(vehicle).years })}
        </p>
      )}
      {free && !driverError && (
        <BookingForm
          action={createAgencyBookingAction.bind(null, client.id, vehicle.id, locale)}
          period={period}
          optionIds={options.map((o) => o.id)}
          expectedTotalCents={total}
          labels={{
            submit: paperStage ? t("submitPaper") : t("submit"),
            submitting: tb("submitting"),
          }}
          errors={
            Object.fromEntries(BOOKING_FORM_ERRORS.map((k) => [k, errorText(k)])) as Record<
              BookingFormError,
              string
            >
          }
        >
          {paperStage && (
            <fieldset className="bg-surface rounded-card space-y-4 p-4">
              <legend className="font-semibold">{t("paperTitle")}</legend>
              <p className="text-sm">
                {paperStage === "finished" ? t("paperNoteFinished") : t("paperNoteOngoing")}
              </p>
              <div className="grid gap-4 sm:grid-cols-2">
                {number(PAPER_FIELDS.pickupKm, t("pickupKm"))}
                {fuel(PAPER_FIELDS.pickupFuel, t("pickupFuel"))}
                {paperStage === "finished" && (
                  <>
                    {number(PAPER_FIELDS.returnKm, t("returnKm"))}
                    {fuel(PAPER_FIELDS.returnFuel, t("returnFuel"))}
                  </>
                )}
              </div>
            </fieldset>
          )}
          {partner && (
            <div className="space-y-2">
              <p className="text-sm">{t("orderNumberHint", { partner: partner.companyName })}</p>
              <SavOrderFields />
            </div>
          )}
          {negotiatedRateCents !== null && !partner && (
            <Field label={t("rateNote")} hint={t("rateNoteHint")} hintId="rate-note-hint">
              <textarea
                name={RATE_NOTE_FIELD}
                required
                rows={2}
                maxLength={MAX_RATE_NOTE_LENGTH}
                aria-describedby="rate-note-hint"
                className={FIELD_CONTROL}
              />
            </Field>
          )}
          <label className="flex items-start gap-3">
            <input
              type="checkbox"
              name={TERMS_FIELD}
              value={terms.version}
              required
              className="accent-link mt-0.5 size-6 shrink-0"
            />
            <span>{t("termsAccepted", { version: terms.version })}</span>
          </label>
        </BookingForm>
      )}
      <p className="text-muted text-sm">{paperStage ? t("afterPaper") : t("afterSubmit")}</p>
    </div>
  );
}

/**
 * The partner's order form (D40): number and plate typed or read from a photo, and the repair-order
 * number; any of them may come later (the booking then waits).
 */
async function SavOrderFields() {
  const t = await getTranslations("Sav.fields");
  return (
    <OrderScanFields
      labels={{
        orderNumber: t("orderNumber"),
        plate: t("plate"),
        repairOrder: t("repairOrder"),
        scan: t("scan"),
        reading: t("reading"),
        read: t("read"),
        readFailed: t("readFailed"),
        photo: t("photo"),
        imported: t("imported"),
        badFile: t("badFile"),
      }}
    />
  );
}
