import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { ReturnChargeForm } from "@/components/admin/return-charge-form";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import { RETURN_CHARGE_KINDS } from "@/lib/return-charges";
import { listChargeProposals } from "@/server/return-charges";
import { addReturnChargeAction, removeReturnChargeAction } from "../actions";
import type { BookingFileData, BookingState } from "./state";

/** "45,00": the proposal prefilled in the amount field (euros, as staff types them). */
const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");

/**
 * Return fees (D59): once the car is back, the late return and missing fuel the owner's scale
 * proposes; staff charges each one as is, with another amount and a reason, or not at all. The
 * fees charged are listed, withdrawable (the invoice is corrected again).
 */
export async function BookingReturnCharges({
  booking,
  state,
  canEdit,
}: {
  booking: BookingFileData;
  state: BookingState;
  /** The BOOKINGS right: only it charges or withdraws a fee. */
  canEdit: boolean;
}) {
  // A courtesy car is never charged (D59); a rental not invoiced yet has nothing to correct.
  if (!state.returned || booking.status !== "COMPLETED" || booking.billedToPartner || !state.paid) {
    return null;
  }
  const [t, format, proposals] = await Promise.all([
    getTranslations("ReturnCharges"),
    getFormatter(),
    canEdit ? listChargeProposals(booking.id) : Promise.resolve([]),
  ]);
  const charged = new Set(booking.charges.map((c) => c.kind));
  const undecided = RETURN_CHARGE_KINDS.filter((k) => !charged.has(k));
  if (booking.charges.length === 0 && (!canEdit || undecided.length === 0)) return null;
  return (
    <div id="return-charges" className="scroll-mt-24 space-y-3 border-t pt-4 text-sm">
      <h2 className={SECTION_TITLE}>{t("title")}</h2>
      {booking.charges.map((c) => (
        <div key={c.kind} className="space-y-1">
          <p className="font-medium">
            {t(`line.${c.kind}`, { units: c.quantity, amount: formatCents(format, c.amountCents) })}
          </p>
          <p className="text-muted">
            {t("chargedBy", {
              name: c.createdByStaffName,
              date: formatDateTime(format, c.createdAt),
            })}
            {c.proposedCents !== null && c.proposedCents !== c.amountCents && (
              <> {t("proposedWas", { amount: formatCents(format, c.proposedCents) })}</>
            )}
            {c.note && <> {t("reason", { note: c.note })}</>}
          </p>
          {canEdit && (
            <ActionButton
              small
              variant="danger"
              label={t("remove")}
              confirm={t("removeConfirm")}
              action={removeReturnChargeAction.bind(null, booking.id, c.kind)}
            />
          )}
        </div>
      ))}
      {canEdit &&
        undecided.map((kind) => {
          const proposal = proposals.find((p) => p.kind === kind);
          const form = (
            <ReturnChargeForm
              id={`charge-${kind}`}
              defaultAmount={proposal ? euros(proposal.amountCents) : ""}
              action={addReturnChargeAction.bind(null, booking.id, kind)}
            />
          );
          // Proposed by the scale: shown at once. Otherwise staff may still charge, with a reason.
          return proposal ? (
            <div key={kind} className="space-y-2">
              <p className="font-medium">
                {t(`proposal.${kind}`, {
                  units: proposal.quantity,
                  amount: formatCents(format, proposal.amountCents),
                })}
              </p>
              {form}
              <p className="text-muted">{t("notCharged")}</p>
            </div>
          ) : (
            <details key={kind} className="space-y-3">
              <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
                {t(`manual.${kind}`)}
              </summary>
              {form}
            </details>
          );
        })}
    </div>
  );
}
