import { getTranslations } from "next-intl/server";
import { OrderScanFields } from "@/components/admin/order-scan-fields";
import { BookingForm } from "@/components/booking-form";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";
import { FIELD_CONTROL, FIELD_PICKER, SUBSECTION_TITLE } from "@/components/ui";
import { PAPER_PARAM } from "@/lib/paper-booking";
import { ORDER_NUMBER_FIELD } from "@/lib/service-partner";
import { timeSlotsWith } from "@/lib/rental-search";
import type { listAvailableVehicles } from "@/server/vehicles";
import { createPaperRentalAction } from "../actions";
import { BOOKING_FORM_ERRORS, getBookingErrorText } from "./errors";
import { PaperPeriodFields } from "./paper-sav";

/**
 * A rental already under way (D28): the car, the departure and the return, nothing else (owner
 * request 2026-12-24). Recorded to know which cars are out; the booking file follows the rest.
 */
export async function PaperRental({
  vehicles,
  locale,
  defaultTime,
}: {
  vehicles: Awaited<ReturnType<typeof listAvailableVehicles>>;
  locale: string;
  defaultTime: string;
}) {
  const [t, tb, ts, errorText] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Booking"),
    getTranslations("Sav.fields"),
    getBookingErrorText(),
  ]);
  const label = t("pickup");
  const start = (
    <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
      <legend className="sr-only">{label}</legend>
      <Field label={label}>
        <DateField
          name="start"
          required
          max="today"
          aria-label={`${label}, ${t("date")}`}
          className={FIELD_PICKER}
        />
      </Field>
      <Field label={t("time")}>
        <select
          name="startTime"
          defaultValue={defaultTime}
          aria-label={`${label}, ${t("time")}`}
          className={FIELD_CONTROL}
        >
          {timeSlotsWith(defaultTime).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
    </fieldset>
  );
  return (
    <section
      aria-labelledby="paper-title"
      className="bg-background rounded-card shadow-card space-y-4 border p-4 sm:p-5"
    >
      <h2 id="paper-title" className={SUBSECTION_TITLE}>
        {t("paperTitle")}
      </h2>
      <p className="text-muted text-sm">{t("paperNote")}</p>
      <BookingForm
        action={createPaperRentalAction.bind(null, locale)}
        period={{ [PAPER_PARAM]: "1" }}
        expectedTotalCents={0}
        labels={{ submit: t("paperSubmit"), submitting: tb("submitting") }}
        errors={Object.fromEntries(BOOKING_FORM_ERRORS.map((k) => [k, errorText(k)]))}
        errorFields={{
          vehicleNotFound: "vehicle",
          unavailable: "vehicle",
          paperOverlap: "vehicle",
          invalidDates: "start",
          paperNotStarted: "start",
          paperTooOld: "start",
          orderNumberRequired: ORDER_NUMBER_FIELD,
        }}
      >
        <Field label={t("vehicle")}>
          <select name="vehicle" required defaultValue="" className={FIELD_CONTROL}>
            <option value="">{t("chooseVehicle")}</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.brand} {v.model} · {v.plate}
              </option>
            ))}
          </select>
        </Field>
        <PaperPeriodFields
          start={start}
          slots={timeSlotsWith(defaultTime)}
          defaultTime={defaultTime}
          labels={{
            sav: t("paperSav"),
            savHint: t("paperSavHint"),
            return: t("return"),
            date: t("date"),
            time: t("time"),
            openEndHint: t("openEndHint"),
          }}
          orderFields={
            <OrderScanFields
              labels={{
                orderNumber: ts("orderNumber"),
                plate: ts("plate"),
                repairOrder: ts("repairOrder"),
                scan: ts("scan"),
                reading: ts("reading"),
                read: ts("read"),
                readFailed: ts("readFailed"),
                photo: ts("photo"),
                imported: ts("imported"),
                badFile: ts("badFile"),
              }}
            />
          }
        />
      </BookingForm>
    </section>
  );
}
