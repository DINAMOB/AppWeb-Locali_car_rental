import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { PaymentForm } from "@/components/admin/payment-form";
import { InvoiceLinks } from "@/components/invoice-links";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import type { AdminPermission } from "@/server/roles";
import { correctInvoiceAction, settleBalanceAction } from "../actions";
import { BookingChanges, type Replacements } from "./changes";
import { BookingExtensionsBlock } from "./extensions";
import { BookingReturnCharges } from "./return-charges";
import { BookingDeposit } from "./deposit";
import {
  depositInSteps,
  PANEL_CLASS,
  type BookingExtensions,
  type BookingFileData,
  type BookingState,
} from "./state";

/**
 * Deposit once the car is out, extensions, payments, invoices, then the changes still allowed:
 * one panel. The payment itself is one of the steps (steps.tsx).
 */
export async function BookingMoney({
  booking,
  state,
  extensions,
  replacements,
  locale,
  allowed,
  correctInvoiceOpen = false,
}: {
  booking: BookingFileData;
  state: BookingState;
  extensions: BookingExtensions;
  replacements: Replacements;
  locale: string;
  allowed: (permission: AdminPermission) => boolean;
  correctInvoiceOpen?: boolean;
}) {
  const [ta, format] = await Promise.all([getTranslations("Admin"), getFormatter()]);
  const { pickedUp, paid, paidCents, rentalTotalCents, reschedulable } = state;
  const balanceCents = rentalTotalCents - paidCents;
  return (
    <div className={`${PANEL_CLASS} space-y-4 [&>*:first-child]:border-t-0 [&>*:first-child]:pt-0`}>
      {/* Until the keys go out the deposit is one of the steps above (steps.tsx). */}
      {!depositInSteps(booking, state) && (
        <div id="deposit" className="scroll-mt-24 space-y-3">
          <h2 className={SECTION_TITLE}>{ta("bookingFile.depositTitle")}</h2>
          <BookingDeposit booking={booking} state={state} />
        </div>
      )}
      <BookingExtensionsBlock booking={booking} state={state} extensions={extensions} />
      {booking.payments.map((p) => (
        <p key={p.id} className="text-sm">
          {p.method === "ONLINE"
            ? ta("payment.recordedOnline", {
                date: formatDateTime(format, p.paidAt),
                amount: formatCents(format, p.amountCents),
              })
            : ta(p.amountCents < 0 ? "payment.refunded" : "payment.recorded", {
                date: formatDateTime(format, p.paidAt),
                amount: formatCents(format, Math.abs(p.amountCents)),
                method: ta(`payment.method.${p.method}`),
                name: p.recordedByName,
              })}
        </p>
      ))}
      <BookingReturnCharges booking={booking} state={state} canEdit={allowed("BOOKINGS")} />
      {paid && balanceCents !== 0 && paidCents > 0 && (
        // Dates or price changed after payment: what the counter still has to settle. Compared
        // with the rental's own total: an extension billed apart is paid in its own block.
        <div id="balance" className="scroll-mt-24 space-y-3">
          <p role="note" className="border-danger border-l-4 py-2 pl-4 text-sm">
            {ta(balanceCents > 0 ? "bookingFile.balanceDue" : "bookingFile.balanceRefund", {
              paid: formatCents(format, paidCents),
              total: formatCents(format, rentalTotalCents),
              diff: formatCents(format, Math.abs(balanceCents)),
            })}
          </p>
          {!booking.billedToPartner && allowed("BOOKINGS") && (
            <PaymentForm
              kind={balanceCents > 0 ? "balance" : "refund"}
              total={formatCents(format, Math.abs(balanceCents))}
              label={ta(balanceCents > 0 ? "payment.balanceSubmit" : "payment.refundSubmit", {
                total: formatCents(format, Math.abs(balanceCents)),
              })}
              action={settleBalanceAction.bind(null, booking.id, balanceCents)}
            />
          )}
        </div>
      )}
      <InvoiceLinks bookingId={booking.id} />
      {paid && allowed("PAYMENTS") && (
        <details
          id="correct-invoice"
          open={correctInvoiceOpen}
          className="scroll-mt-24 space-y-3 border-t pt-4 text-sm"
        >
          <summary className={`${ACTION_LINK} cursor-pointer list-none`}>
            {ta("bookingFile.correctInvoice")}
          </summary>
          <p className="text-muted">{ta("bookingFile.correctInvoiceHint")}</p>
          <ActionButton
            label={ta("bookingFile.correctInvoice")}
            confirm={ta("bookingFile.correctInvoiceConfirm")}
            action={correctInvoiceAction.bind(null, booking.id, locale)}
          />
        </details>
      )}
      {reschedulable && (
        <BookingChanges
          booking={booking}
          replacements={replacements}
          locale={locale}
          pickedUp={pickedUp}
        />
      )}
    </div>
  );
}
