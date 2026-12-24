import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { DepositCaptureForm } from "@/components/admin/deposit-capture-form";
import { PHONE_ACTION } from "@/components/ui";
import { formatDateTime } from "@/lib/date-format";
import { needsDeposit } from "@/lib/deposit";
import { formatCents } from "@/lib/money";
import { endOrOpen } from "@/lib/open-end";
import { allowOnSiteDepositAction, captureDepositAction, releaseDepositAction } from "../actions";
import type { BookingFileData, BookingState } from "./state";

/** The deposit: where it stands, then what can be done with it now. */
export async function BookingDeposit({
  booking,
  state,
  docked = false,
}: {
  booking: BookingFileData;
  state: BookingState;
  /** The page's next step: on phones its button stays at the bottom of the screen. */
  docked?: boolean;
}) {
  const [ta, format] = await Promise.all([getTranslations("Admin"), getFormatter()]);
  const { pickedUp, returned } = state;
  const held = booking.depositStatus === "HELD";
  return (
    <div className="space-y-3 text-[0.9375rem]">
      <p>
        {ta(`deposit.status.${booking.depositStatus}`, {
          amount: formatCents(format, booking.depositCents),
          kept: formatCents(format, booking.depositCapturedCents ?? 0),
        })}
        {booking.youngDriver && <> {ta("deposit.youngDriver")}</>}
      </p>
      {held && booking.depositHeldUntil && (
        <p
          className={
            booking.depositHeldUntil < endOrOpen(booking.endAt) ? "text-danger" : undefined
          }
        >
          {ta(
            booking.depositHeldUntil < endOrOpen(booking.endAt)
              ? "deposit.holdEndsEarly"
              : "deposit.holdEnds",
            { date: formatDateTime(format, booking.depositHeldUntil) },
          )}
        </p>
      )}
      {needsDeposit(booking) && !pickedUp && (
        <div className={docked ? PHONE_ACTION : ""}>
          <ActionButton
            variant={docked ? "primary" : "secondary"}
            label={ta("deposit.allowOnSite")}
            confirm={ta("deposit.allowOnSiteConfirm")}
            action={allowOnSiteDepositAction.bind(null, booking.id)}
          />
        </div>
      )}
      {held && (!pickedUp || returned) && (
        <ActionButton
          label={ta("deposit.release")}
          confirm={ta("deposit.releaseConfirm")}
          action={releaseDepositAction.bind(null, booking.id)}
        />
      )}
      {held && pickedUp && (
        <DepositCaptureForm action={captureDepositAction.bind(null, booking.id)} />
      )}
    </div>
  );
}
