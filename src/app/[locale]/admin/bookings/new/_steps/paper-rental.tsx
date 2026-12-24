import { getTranslations } from "next-intl/server";
import { BookingForm } from "@/components/booking-form";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";
import { FIELD_CONTROL, FIELD_PICKER, SUBSECTION_TITLE } from "@/components/ui";
import { PAPER_PARAM } from "@/lib/paper-booking";
import { timeSlotsWith } from "@/lib/rental-search";
import type { listAvailableVehicles } from "@/server/vehicles";
import { createPaperRentalAction } from "../actions";
import { BOOKING_FORM_ERRORS, getBookingErrorText } from "./errors";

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
  const [t, tb, errorText] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Booking"),
    getBookingErrorText(),
  ]);
  const side = (name: "start" | "end", label: string) => (
    <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
      <legend className="sr-only">{label}</legend>
      <Field label={label}>
        <DateField
          name={name}
          required
          max={name === "start" ? "today" : undefined}
          after={name === "end" ? "start" : undefined}
          aria-label={`${label}, ${t("date")}`}
          className={FIELD_PICKER}
        />
      </Field>
      <Field label={t("time")}>
        <select
          name={`${name}Time`}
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
        <div className="grid gap-4 sm:grid-cols-2">
          {side("start", t("pickup"))}
          {side("end", t("return"))}
        </div>
      </BookingForm>
    </section>
  );
}
