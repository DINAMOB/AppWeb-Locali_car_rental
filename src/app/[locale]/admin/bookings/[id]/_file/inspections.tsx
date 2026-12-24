import { getTranslations } from "next-intl/server";
import { DamageForm } from "@/components/fleet-care/forms";
import { InspectionView } from "@/components/fleet-care/views";
import { ACTION_LINK } from "@/components/ui";
import { PANEL_CLASS, type BookingFileData } from "./state";

/** The reports already made, pick-up then return. The one to come is a step (steps.tsx). */
export async function BookingInspections({ booking }: { booking: BookingFileData }) {
  const t = await getTranslations("FleetCare");
  return (["PICKUP", "RETURN"] as const).map((kind) => {
    const done = booking.inspections.find((i) => i.kind === kind);
    return (
      done && (
        <div key={kind} id={`inspection-${kind}`} className={`${PANEL_CLASS} scroll-mt-24`}>
          <InspectionView inspection={done}>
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
        </div>
      )
    );
  });
}
