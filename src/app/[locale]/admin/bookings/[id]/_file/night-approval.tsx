import { getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { BUTTON_SECONDARY, SECTION_TITLE } from "@/components/ui";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { approveNightBookingAction } from "../actions";
import type { BookingFileData } from "./state";
import { getWhen } from "./when";

/**
 * Online booking for the night (D62): staff accepts it here, or refuses it with the usual
 * cancellation. While the customer has not clicked the emailed link, nothing to decide yet.
 */
export async function NightApproval({ booking }: { booking: BookingFileData }) {
  if (booking.status !== "PENDING" || !booking.needsApproval) return null;
  const [ta, when] = await Promise.all([getTranslations("Admin"), getWhen()]);
  return (
    <section
      aria-labelledby="night-approval"
      className="border-warning bg-background rounded-card shadow-card space-y-3 border border-l-4 p-4 max-md:-order-2 sm:p-5"
    >
      <h2 id="night-approval" className={SECTION_TITLE}>
        {ta("nightApproval.title")}
      </h2>
      <p>
        {ta("nightApproval.text", {
          from: RENTAL_POLICY.nightStartHour,
          to: RENTAL_POLICY.nightEndHour,
          deadline: booking.approvalDueAt ? when(booking.approvalDueAt) : "…",
        })}
      </p>
      {booking.expiresAt ? (
        <p className="text-muted text-sm">{ta("nightApproval.waitingLink")}</p>
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton
            variant="primary"
            label={ta("nightApproval.approve")}
            action={approveNightBookingAction.bind(null, booking.id)}
          />
          <a href="#cancel" className={BUTTON_SECONDARY}>
            {ta("nightApproval.refuse")}
          </a>
        </div>
      )}
    </section>
  );
}
