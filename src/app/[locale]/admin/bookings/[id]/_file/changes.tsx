import { getFormatter, getTranslations } from "next-intl/server";
import { RescheduleForm } from "@/components/admin/reschedule-form";
import { VehicleChangeForm } from "@/components/admin/vehicle-change-form";
import { DISCLOSURE } from "@/components/ui";
import { agencyParts } from "@/lib/extension";
import { formatCents } from "@/lib/money";
import type { listReplacementVehicles } from "@/server/vehicles";
import { changeBookingVehicleAction, rescheduleBookingAction } from "../actions";
import type { BookingFileData } from "./state";

export type Replacements = Awaited<ReturnType<typeof listReplacementVehicles>>;

/**
 * New dates or price (D36) and another car (D46) until the keys go out; once the car is out,
 * only the return date and the price (owner request: simpler than an extension).
 */
export async function BookingChanges({
  booking,
  replacements,
  locale,
  pickedUp,
}: {
  booking: BookingFileData;
  replacements: Replacements;
  locale: string;
  pickedUp: boolean;
}) {
  const [ta, format] = await Promise.all([getTranslations("Admin"), getFormatter()]);
  return (
    <>
      <details className="border-t pt-4 text-[0.9375rem] open:space-y-3">
        <summary className={`${DISCLOSURE} text-base`}>{ta("bookingFile.rescheduleTitle")}</summary>
        {/* The id inside the fold: a link to it opens the fold. */}
        <p id="reschedule" className="text-muted scroll-mt-36">
          {ta(pickedUp ? "bookingFile.rescheduleOutHint" : "bookingFile.rescheduleHint", {
            rate: formatCents(format, booking.dailyRateCents),
          })}
        </p>
        <RescheduleForm
          startFixed={pickedUp}
          rateFixed={booking.billedToPartner}
          action={rescheduleBookingAction.bind(null, booking.id, locale)}
          defaults={{
            start: agencyParts(booking.startAt),
            end: agencyParts(booking.endAt ?? new Date(booking.startAt.getTime() + 86_400_000)),
            rate: format.number(booking.dailyRateCents / 100, {
              minimumFractionDigits: 2,
              useGrouping: false,
            }),
          }}
          labels={{
            departure: ta("bookingFile.departure"),
            return: ta("bookingFile.return"),
            date: ta("extension.date"),
            time: ta("extension.time"),
            rate: ta("bookingFile.rescheduleRate"),
            rateNote: ta("bookingFile.rescheduleRateNote"),
            submit: ta("bookingFile.rescheduleSubmit"),
            confirm: ta("bookingFile.rescheduleConfirm"),
            done: ta("bookingFile.rescheduleDone"),
            errors: Object.fromEntries(
              (
                [
                  "rescheduleInvalid",
                  "rescheduleSame",
                  "rescheduleClosed",
                  "rescheduleExtended",
                  "rescheduleStartFixed",
                  "rescheduleUnavailable",
                  "invalidRate",
                  "rateNoteRequired",
                  "statusChanged",
                ] as const
              ).map((k) => [k, ta(`errors.${k}`)]),
            ),
          }}
        />
      </details>
      {!pickedUp && (
        <details className="border-t pt-4 text-[0.9375rem] open:space-y-3">
          <summary className={`${DISCLOSURE} text-base`}>
            {ta("bookingFile.changeVehicleTitle")}
          </summary>
          <p id="change-vehicle" className="text-muted scroll-mt-36">
            {ta("bookingFile.changeVehicleHint")}
          </p>
          <VehicleChangeForm
            action={changeBookingVehicleAction.bind(null, booking.id, locale)}
            vehicles={replacements.map((v) => ({
              id: v.id,
              label: ta("bookingFile.changeVehicleOption", {
                name: `${v.brand} ${v.model}`,
                plate: v.plate,
                rate: formatCents(format, v.dailyRateCents),
              }),
            }))}
            canReprice={!booking.billedToPartner && booking.endAt !== null}
            labels={{
              vehicle: ta("bookingFile.changeVehicleField"),
              none: ta("bookingFile.changeVehicleNone"),
              reprice: ta("bookingFile.changeVehicleReprice"),
              repriceHint: ta("bookingFile.changeVehicleRepriceHint", {
                total: formatCents(format, booking.totalCents),
              }),
              submit: ta("bookingFile.changeVehicleSubmit"),
              confirm: ta("bookingFile.changeVehicleConfirm"),
              done: ta("bookingFile.changeVehicleDone"),
              errors: Object.fromEntries(
                (
                  [
                    "vehicleChangeSame",
                    "vehicleChangeUnavailable",
                    "vehicleChangeYoungDriver",
                    "rescheduleClosed",
                    "rescheduleExtended",
                    "statusChanged",
                  ] as const
                ).map((k) => [k, ta(`errors.${k}`)]),
              ),
            }}
          />
        </details>
      )}
    </>
  );
}
