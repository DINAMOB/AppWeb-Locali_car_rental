import { useTranslations } from "next-intl";
import { Field } from "@/components/field";
import { FIELD_CONTROL } from "@/components/ui";
import { CUSTOMER_NOTE_MAX } from "@/lib/booking-extras";

/** Optional flight number and note of a booking form (parseBookingExtras reads them). */
export function BookingExtrasFields() {
  const t = useTranslations("Booking.extras");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <Field label={t("flightNumber")} hint={t("flightNumberHint")}>
        <input
          name="flightNumber"
          maxLength={12}
          autoCapitalize="characters"
          autoComplete="off"
          className={FIELD_CONTROL}
        />
      </Field>
      <Field label={t("customerNote")} className="sm:col-span-2">
        <textarea
          name="customerNote"
          rows={3}
          maxLength={CUSTOMER_NOTE_MAX}
          placeholder={t("customerNoteHint")}
          className={FIELD_CONTROL}
        />
      </Field>
    </div>
  );
}
