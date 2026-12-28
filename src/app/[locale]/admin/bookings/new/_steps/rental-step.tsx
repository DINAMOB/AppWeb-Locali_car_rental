import { getFormatter, getTranslations } from "next-intl/server";
import { AddressField } from "@/components/address-field";
import { AutoSubmitForm } from "@/components/admin/auto-submit-form";
import { DateField } from "@/components/date-field";
import { Field } from "@/components/field";
import { BUTTON_PRIMARY, FIELD_CONTROL, FIELD_PICKER, LABEL } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { AGENCY } from "@/lib/agency";
import { RATE_PARAM, type readAgencyRate } from "@/lib/agency-rate";
import { DELIVERY_FEE_FIELD } from "@/lib/delivery-fee";
import { formatCents } from "@/lib/money";
import type { checkPaperPeriod } from "@/lib/paper-booking";
import { OPTION_FIELD } from "@/lib/rental-options";
import { MAX_PLACE_LENGTH, PLACE_FIELDS, type readPlaces } from "@/lib/rental-places";
import { timeSlotsWith, type parseOpenStart, type parseRentalSearch } from "@/lib/rental-search";
import type { resolveDelivery } from "@/server/delivery";
import type { OfferedOption } from "@/server/rental-options";
import type { getServicePartner } from "@/server/service-partner";
import type { getActiveVehicle, listBookableVehicles } from "@/server/vehicles";
import { getBookingErrorText } from "./errors";
import { STEP_PARAM } from "@/lib/agency-steps";

/** Step 2: the car, the dates, places and delivery, agreed rate, options (kind chosen above). */
export async function RentalStep({
  action,
  clientId,
  query,
  vehicles,
  vehicleId,
  vehicle,
  sav,
  paper,
  kindQuery,
  partner,
  search,
  paperPeriod,
  places,
  feeRaw,
  delivery,
  rateRaw,
  rate,
  offeredOptions,
  chosenOptions,
  defaultTime,
  recentTimes,
}: {
  action: string;
  clientId: string;
  /** The page's URL parameters: the form shows back what was typed. */
  query: Record<string, string | string[] | undefined>;
  vehicles: Awaited<ReturnType<typeof listBookableVehicles>>;
  vehicleId: string;
  vehicle: Awaited<ReturnType<typeof getActiveVehicle>>;
  sav: boolean;
  paper: boolean;
  /** The kind of booking chosen above the steps (SAV, paper), sent again with the form. */
  kindQuery: Record<string, string>;
  partner: Awaited<ReturnType<typeof getServicePartner>>;
  search: ReturnType<typeof parseRentalSearch> | ReturnType<typeof parseOpenStart> | null;
  paperPeriod: ReturnType<typeof checkPaperPeriod> | null;
  places: ReturnType<typeof readPlaces> | null;
  feeRaw: string;
  delivery: Awaited<ReturnType<typeof resolveDelivery>> | null;
  rateRaw: string;
  rate: ReturnType<typeof readAgencyRate> | null;
  offeredOptions: OfferedOption[];
  chosenOptions: OfferedOption[];
  /** Pre-filled pick-up and return time: now, to the minute (agencyDefaultTime). */
  defaultTime: string;
  /** Pick-up only: each minute of the last ten, the agency may set the start back (agencyRecentTimes). */
  recentTimes: string[];
}) {
  const [t, tb, tc, format, errorText] = await Promise.all([
    getTranslations("AgencyBooking"),
    getTranslations("Booking"),
    getTranslations("Cars"),
    getFormatter(),
    getBookingErrorText(),
  ]);
  const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
  // Courtesy car (D34): the car starts from the partner's garage unless staff typed another
  // place (an emptied field stays empty: the agency). The return starts as the same place.
  const pickupPlace = first(query[PLACE_FIELDS.pickup]) ?? (sav ? (partner?.address ?? "") : "");
  const timeSelect = (name: string, side: string, near: string[] = []) => {
    const value = first(query[name]) ?? defaultTime;
    return (
      <Field label={t("time")}>
        <select
          name={name}
          defaultValue={value}
          aria-label={`${side}, ${t("time")}`}
          className={FIELD_CONTROL}
        >
          {timeSlotsWith(value, ...near).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
    );
  };

  return (
    <>
      {/* Sent as soon as the car and both dates are filled in: the price follows each change. */}
      <AutoSubmitForm
        action={action}
        reset={{ vehicle: [RATE_PARAM] }}
        fallback={
          <button type="submit" className={BUTTON_PRIMARY}>
            {t("seePrice")}
          </button>
        }
        className="space-y-4"
      >
        <input type="hidden" name="client" value={clientId} />
        {/* Stays on this step while it is filled in; Next leads to the summary. */}
        <input type="hidden" name={STEP_PARAM} value="3" />
        {Object.entries(kindQuery).map(([name, value]) => (
          <input key={name} type="hidden" name={name} value={value} />
        ))}
        <Field label={t("vehicle")}>
          <select name="vehicle" required defaultValue={vehicleId} className={FIELD_CONTROL}>
            <option value="">{t("chooseVehicle")}</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>
                {v.brand} {v.model} · {v.plate} · {tc(`category.${v.category}`)} ·{" "}
                {tc("perDay", { price: formatCents(format, v.dailyRateCents) })}
              </option>
            ))}
          </select>
        </Field>
        {/* Date and time in two frames each: "Pickup" + "Time", "Return" + "Time". */}
        <div className="grid gap-4 sm:grid-cols-2">
          <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
            <legend className="sr-only">{t("pickup")}</legend>
            <Field label={t("pickup")}>
              <DateField
                name="start"
                required
                // No past day, except a rental signed on paper (D28).
                min={paper ? undefined : "today"}
                aria-label={`${t("pickup")}, ${t("date")}`}
                defaultValue={first(query.start)}
                className={FIELD_PICKER}
              />
            </Field>
            {timeSelect("startTime", t("pickup"), paper ? [] : recentTimes)}
          </fieldset>
          {/* SAV: the return may stay empty (D42). */}
          <fieldset className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
            <legend className="sr-only">{t("return")}</legend>
            <Field label={t("return")}>
              <DateField
                name="end"
                required={!sav}
                after="start"
                min={paper ? undefined : "today"}
                aria-label={`${t("return")}, ${t("date")}`}
                defaultValue={first(query.end)}
                className={FIELD_PICKER}
              />
            </Field>
            {timeSelect("endTime", t("return"))}
            {sav && <p className="text-muted col-span-2 text-sm">{t("openEndHint")}</p>}
          </fieldset>
        </div>
        {/* Delivery and collection (owner request): empty = at the agency. Priced (D38). */}
        <fieldset className="grid gap-4 sm:grid-cols-2">
          <legend className={`${LABEL} text-muted mb-2`}>{t("placesTitle")}</legend>
          {(["pickup", "dropoff"] as const).map((side) => (
            <Field key={side} label={t(`places.${side}`)}>
              <AddressField
                name={PLACE_FIELDS[side]}
                required={false}
                fillForm={false}
                maxLength={MAX_PLACE_LENGTH}
                defaultValue={
                  side === "pickup"
                    ? pickupPlace
                    : (first(query[PLACE_FIELDS.dropoff]) ?? pickupPlace)
                }
                // The return place copies the pick-up place until staff types another one.
                follow={side === "dropoff" ? PLACE_FIELDS.pickup : undefined}
                placeholder={AGENCY.address ?? t("places.agency")}
                className={FIELD_CONTROL}
              />
            </Field>
          ))}
          <p className="text-muted text-sm sm:col-span-2">{t("places.hint")}</p>
          {places && (
            <Field
              label={t("delivery.fee")}
              hint={t("delivery.feeHint")}
              hintId="delivery-fee-hint"
              className="max-w-40 sm:col-span-2"
            >
              <input
                name={DELIVERY_FEE_FIELD}
                inputMode="decimal"
                defaultValue={feeRaw}
                placeholder={delivery?.ok ? euros(delivery.quotedCents) : ""}
                aria-describedby="delivery-fee-hint"
                className={`${FIELD_CONTROL} tabular-nums`}
              />
            </Field>
          )}
        </fieldset>
        {vehicle && !sav && (
          <Field
            label={t("rate")}
            hint={t("rateHint", { price: formatCents(format, vehicle.dailyRateCents) })}
            hintId="rate-hint"
          >
            <input
              name={RATE_PARAM}
              inputMode="decimal"
              defaultValue={rateRaw}
              placeholder={euros(vehicle.dailyRateCents)}
              aria-describedby="rate-hint"
              className={`${FIELD_CONTROL} tabular-nums`}
            />
          </Field>
        )}
        {offeredOptions.length > 0 && (
          <fieldset className="space-y-2">
            <legend className={`${LABEL} text-muted mb-2`}>{tb("options.legend")}</legend>
            {offeredOptions.map((o) => (
              <label key={o.id} className="flex items-start gap-3">
                <input
                  type="checkbox"
                  name={OPTION_FIELD}
                  value={o.id}
                  defaultChecked={chosenOptions.includes(o)}
                  className="accent-link mt-0.5 size-6 shrink-0"
                />
                <span>
                  {o.name} ·{" "}
                  {tb(o.unit === "RENTAL" ? "options.flat" : "options.price", {
                    amount: formatCents(format, o.dailyRateCents),
                  })}
                  {o.description && (
                    <span className="text-muted block text-sm">{o.description}</span>
                  )}
                </span>
              </label>
            ))}
          </fieldset>
        )}
      </AutoSubmitForm>
      {delivery && !delivery.ok && (
        <p role="alert" className="text-danger text-sm">
          {errorText("invalidDeliveryFee")}
        </p>
      )}
      {rate && !rate.ok && (
        <p role="alert" className="text-danger text-sm">
          {errorText("invalidRate")}
        </p>
      )}
      {sav && !partner && (
        <p role="alert" className="text-danger text-sm">
          <Link href="/admin/partner" className="underline">
            {errorText("partnerMissing")}
          </Link>
        </p>
      )}
      {search?.kind === "invalid" && (
        <p role="alert" className="text-danger text-sm">
          {tb(search.error === "startInPast" ? "errors.startInPast" : "errors.invalidDates")}
        </p>
      )}
      {paperPeriod && !paperPeriod.ok && (
        <p role="alert" className="text-danger text-sm">
          {errorText(paperPeriod.error)}
        </p>
      )}
    </>
  );
}
