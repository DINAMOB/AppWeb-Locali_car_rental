import { useTranslations } from "next-intl";
import { LABEL } from "@/components/ui";
import { CUSTOMER_NOTE_MAX } from "@/lib/booking-extras";

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

/** Optional flight number and note of a booking form (parseBookingExtras reads them). */
export function BookingExtrasFields() {
  const t = useTranslations("Booking.extras");
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <label className="block min-w-0">
        <span className={`${LABEL} text-muted mb-1 block`}>{t("flightNumber")}</span>
        <input
          name="flightNumber"
          maxLength={12}
          autoCapitalize="characters"
          autoComplete="off"
          className={INPUT}
        />
        <span className="text-muted mt-1 block text-xs">{t("flightNumberHint")}</span>
      </label>
      <label className="block min-w-0 sm:col-span-2">
        <span className={`${LABEL} text-muted mb-1 block`}>{t("customerNote")}</span>
        <textarea
          name="customerNote"
          rows={3}
          maxLength={CUSTOMER_NOTE_MAX}
          placeholder={t("customerNoteHint")}
          className={INPUT}
        />
      </label>
    </div>
  );
}
