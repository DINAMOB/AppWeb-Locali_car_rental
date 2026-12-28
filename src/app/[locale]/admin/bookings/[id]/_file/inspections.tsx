import { getTranslations } from "next-intl/server";
import { FileFold } from "@/components/admin/file-fold";
import { DamageForm, ReturnMileageForm } from "@/components/fleet-care/forms";
import { InspectionView } from "@/components/fleet-care/views";
import { ReportSignForm } from "@/components/fleet-care/report-sign-form";
import { ACTION_LINK } from "@/components/ui";
import { reportSignature } from "@/server/inspection-signatures";
import { recordReturnMileageAction, signReportOnSiteAction } from "../inspection/actions";
import { returnMileageMissing, type BookingFileData } from "./state";

/** The reports already made, pick-up then return. The one to come is a step (steps.tsx). */
export async function BookingInspections({ booking }: { booking: BookingFileData }) {
  const t = await getTranslations("FleetCare");
  const noMileage = returnMileageMissing(booking);
  return (["PICKUP", "RETURN"] as const).map((kind) => {
    const done = booking.inspections.find((i) => i.kind === kind);
    if (!done) return null;
    const signature = reportSignature(done, booking);
    const toFill = kind === "RETURN" && noMileage;
    return (
      <FileFold
        key={kind}
        id={`inspection-${kind}`}
        title={t(`kind.${kind}`)}
        aside={
          toFill
            ? t("mileageToFill")
            : signature.current
              ? t("signature.done")
              : signature.canSign && t("signature.missing")
        }
        tone={toFill ? "warning" : "plain"}
        open={toFill}
      >
        {toFill && <ReturnMileageForm action={recordReturnMileageAction.bind(null, booking.id)} />}
        <InspectionView
          bare
          inspection={done}
          signature={signature}
          signForm={
            <details>
              <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
                {t("signature.askOnSite")}
              </summary>
              <div className="mt-4">
                <ReportSignForm
                  action={signReportOnSiteAction.bind(null, booking.id, done.id, signature.digest)}
                  signer={booking.user.name}
                />
              </div>
            </details>
          }
        >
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
      </FileFold>
    );
  });
}
