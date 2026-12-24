import { getFormatter, getTranslations } from "next-intl/server";
import { PaymentForm } from "@/components/admin/payment-form";
import { DamageForm, InspectionForm } from "@/components/fleet-care/forms";
import { InspectionView } from "@/components/fleet-care/views";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { earlyReturnEnd } from "@/lib/booking-change";
import type { InspectionKind } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { VEHICLE_HOLDS, holdState } from "@/lib/vehicle-state";
import { recordPaymentAction } from "../actions";
import { PANEL_CLASS, type BookingFileData, type BookingState } from "./state";
import { getWhen } from "./when";

const KINDS: InspectionKind[] = ["PICKUP", "RETURN"];

/** Pick-up and return: the report once done, else its form or what stops it. */
export async function BookingInspections({
  booking,
  state,
  now,
  fleet,
}: {
  booking: BookingFileData;
  state: BookingState;
  now: Date;
  /** The car's state after the return (D53) is the fleet's choice: FLEET right only. */
  fleet: boolean;
}) {
  const [t, ta, format, when] = await Promise.all([
    getTranslations("FleetCare"),
    getTranslations("Admin"),
    getFormatter(),
    getWhen(),
  ]);
  const { payable } = state;
  return KINDS.map((kind) => {
    const done = booking.inspections.find((i) => i.kind === kind);
    if (done) {
      return (
        <InspectionView key={kind} inspection={done}>
          {/* Damage noticed at return is tied to this report: the customer sees it too. */}
          {kind === "RETURN" && (
            <details>
              <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
                {t("addDamageFound")}
              </summary>
              <div className="mt-4">
                <DamageForm vehicleId={booking.vehicle.id} inspectionId={done.id} />
              </div>
            </details>
          )}
        </InspectionView>
      );
    }
    const blocked = state.handoverBlocker(kind);
    return (
      <section
        key={kind}
        id={`inspection-${kind}`}
        className={`${PANEL_CLASS} scroll-mt-24 space-y-4`}
      >
        <h2 className={SECTION_TITLE}>{t(`kind.${kind}`)}</h2>
        {blocked ? (
          // What stops the handover, said plainly: it is the next thing to fix.
          <>
            <p role="note" className="border-danger text-danger border-l-4 py-2 pl-4">
              {t(`errors.${blocked}`)}
            </p>
            {/* Not paid yet: cashed right here, then the handover opens (owner request). */}
            {blocked === "paymentMissing" && payable && (
              <PaymentForm
                total={formatCents(format, booking.totalCents)}
                action={recordPaymentAction.bind(null, booking.id, booking.totalCents)}
              />
            )}
          </>
        ) : (
          <InspectionForm
            bookingId={booking.id}
            kind={kind}
            // Back before the planned end: said on the form, with the repricing option.
            plannedEnd={
              kind === "RETURN" &&
              booking.endAt &&
              earlyReturnEnd({ startAt: booking.startAt, endAt: booking.endAt }, now)
                ? when(booking.endAt)
                : undefined
            }
            // A hold set during the rental (breakdown: HS, garage…) is not lost by the return.
            afterReturnDefault={booking.vehicle.holdReason ?? ""}
            afterReturnChoices={
              fleet
                ? [
                    { value: "", label: ta("vehicleState.available") },
                    ...VEHICLE_HOLDS.map((h) => ({
                      value: h,
                      label: ta(`vehicleState.${holdState(h)}`),
                    })),
                  ]
                : []
            }
          />
        )}
      </section>
    );
  });
}
