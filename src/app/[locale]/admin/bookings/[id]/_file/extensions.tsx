import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { PaymentForm } from "@/components/admin/payment-form";
import { ExtensionForm } from "@/components/extension-form";
import { DISCLOSURE } from "@/components/ui";
import { agencyParts } from "@/lib/extension";
import { formatCents } from "@/lib/money";
import {
  decideExtensionAction,
  extendBookingAction,
  recordExtensionPaymentAction,
  withdrawExtensionAction,
} from "../actions";
import type { BookingExtensions, BookingFileData, BookingState } from "./state";
import { getWhen } from "./when";

/** Extensions asked or granted, and the form to extend, folded while nothing is asked. */
export async function BookingExtensionsBlock({
  booking,
  state,
  extensions,
}: {
  booking: BookingFileData;
  state: BookingState;
  extensions: BookingExtensions;
}) {
  const { canExtend } = state;
  if (!canExtend && extensions.length === 0) return null;
  const [ta, format, when] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    getWhen(),
  ]);
  const extensionErrors = Object.fromEntries(
    (
      [
        "extensionInvalidDate",
        "extensionNotLater",
        "extensionTooLong",
        "extensionClosed",
        "extensionPending",
        "extensionUnavailable",
        "rescheduleClosed",
        "rescheduleUnavailable",
        "openEndInvoiced",
        "statusChanged",
      ] as const
    ).map((k) => [k, ta(`errors.${k}`)]),
  );
  return (
    <details
      id="extensions"
      open={extensions.length > 0}
      className="scroll-mt-24 border-t pt-4 text-sm open:space-y-3"
    >
      <summary className={`${DISCLOSURE} text-base`}>{ta("extension.title")}</summary>
      {extensions.map((e) => (
        <div key={e.id} className="space-y-2">
          <p>
            {ta(`extension.line.${e.status}`, {
              from: when(e.previousEndAt),
              to: when(e.newEndAt),
              days: e.extraDays,
              extra: formatCents(format, e.extraCents),
            })}
            {e.decidedByName ? (
              <> {ta("extension.decidedBy", { name: e.decidedByName })}</>
            ) : (
              e.status === "APPROVED" && <> {ta("extension.automatic")}</>
            )}
          </p>
          {e.status === "REQUESTED" && (
            <div className="flex flex-wrap gap-3">
              <ActionButton
                variant="primary"
                label={ta("extension.approve")}
                confirm={ta("extension.approveConfirm")}
                action={decideExtensionAction.bind(null, e.id, true)}
              />
              <ActionButton
                variant="danger"
                label={ta("extension.reject")}
                confirm={ta("extension.rejectConfirm")}
                action={decideExtensionAction.bind(null, e.id, false)}
              />
            </div>
          )}
          {e.status === "APPROVED" &&
            e.billedSeparately &&
            (e.invoice ? (
              <p>{ta("extension.paid")}</p>
            ) : (
              booking.status === "CONFIRMED" && (
                <div className="flex flex-wrap items-end gap-3">
                  <PaymentForm
                    total={formatCents(format, e.extraCents)}
                    label={ta("extension.pay", { total: formatCents(format, e.extraCents) })}
                    action={recordExtensionPaymentAction.bind(null, e.id)}
                  />
                  <ActionButton
                    variant="danger"
                    label={ta("extension.withdraw")}
                    confirm={ta("extension.withdrawConfirm")}
                    action={withdrawExtensionAction.bind(null, e.id)}
                  />
                </div>
              )
            ))}
        </div>
      ))}
      {canExtend && booking.endAt && (
        <ExtensionForm
          action={extendBookingAction.bind(null, booking.id)}
          defaults={agencyParts(new Date(booking.endAt.getTime() + 86_400_000))}
          openEnd={
            booking.billedToPartner
              ? {
                  label: ta("bookingFile.openEnd"),
                  hint: ta("bookingFile.openEndHint"),
                  confirm: ta("bookingFile.openEndConfirm"),
                }
              : undefined
          }
          labels={{
            date: ta("extension.date"),
            time: ta("extension.time"),
            submit: ta("extension.submit"),
            errors: { ...extensionErrors, default: ta("errors.statusChanged") },
          }}
        />
      )}
    </details>
  );
}
