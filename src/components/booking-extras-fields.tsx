import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FIELD_CONTROL } from "@/components/ui";
import { CUSTOMER_NOTE_MAX, FLIGHT_NUMBER_MAX, FLIGHT_NUMBER_PATTERN } from "@/lib/booking-extras";

/** Optional flight number and note of a booking form (parseBookingExtras reads them). */
export function BookingExtrasFields({ values = {} }: { values?: Record<string, string> }) {
  const t = useTranslations("Booking.extras");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("flightNumber")} hint={t("flightNumberHint")}>
        <input
          name="flightNumber"
          defaultValue={values.flightNumber}
          maxLength={FLIGHT_NUMBER_MAX}
          pattern={FLIGHT_NUMBER_PATTERN}
          placeholder={t("flightNumberExample")}
          autoCapitalize="characters"
          spellCheck={false}
          autoComplete="off"
          className={`${FIELD_CONTROL} font-mono uppercase`}
        />
      </Field>
      <Field label={t("customerNote")} className="sm:col-span-2">
        <textarea
          name="customerNote"
          defaultValue={values.customerNote}
          rows={3}
          maxLength={CUSTOMER_NOTE_MAX}
          placeholder={t("customerNoteHint")}
          className={FIELD_CONTROL}
        />
      </Field>
    </div>
  );
}
