import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { FileFold } from "@/components/admin/file-fold";
import { InvoiceCopyForm } from "@/components/admin/invoice-copy-form";
import { PaymentForm } from "@/components/admin/payment-form";
import { InvoiceLinks } from "@/components/invoice-links";
import { ACTION_LINK, SUBSECTION_TITLE } from "@/components/ui";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import type { AdminPermission } from "@/server/roles";
import { listChargeProposals } from "@/server/return-charges";
import { correctInvoiceAction, sendInvoiceCopiesAction, settleBalanceAction } from "../actions";
import { BookingReturnCharges } from "./return-charges";
import { BookingDeposit } from "./deposit";
import { depositInSteps, type BookingFileData, type BookingState } from "./state";

/**
 * Deposit once the car is out, payments, return fees, invoices and their copies: one block, open
 * while something is left to settle. The payment itself is one of the steps (steps.tsx).
 */
export async function BookingMoney({
  booking,
  state,
  locale,
  allowed,
  correctInvoiceOpen = false,
}: {
  booking: BookingFileData;
  state: BookingState;
  locale: string;
  allowed: (permission: AdminPermission) => boolean;
  correctInvoiceOpen?: boolean;
}) {
  const { paid, paidCents, rentalTotalCents } = state;
  // Until the keys go out the deposit is one of the steps; a courtesy car has none.
  const showDeposit = !booking.billedToPartner && !depositInSteps(booking, state);
  if (!showDeposit && !paid && booking.payments.length === 0) return null;
  const canCharge = allowed("BOOKINGS");
  const [ta, format, proposals] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    // Nothing for a rental that cannot be charged (listChargeProposals).
    canCharge && state.returned ? listChargeProposals(booking.id) : [],
  ]);
  const balanceCents = rentalTotalCents - paidCents;
  const unsettled = paid && balanceCents !== 0 && paidCents > 0;
  return (
    <FileFold
      id="money"
      title={ta("bookingFile.moneyTitle")}
      aside={
        unsettled
          ? ta(balanceCents > 0 ? "bookingFile.toPay" : "bookingFile.toRefund", {
              amount: formatCents(format, Math.abs(balanceCents)),
            })
          : paid && formatCents(format, booking.billedToPartner ? rentalTotalCents : paidCents)
      }
      tone={unsettled ? "warning" : "plain"}
      open={unsettled || correctInvoiceOpen || proposals.length > 0}
    >
      {showDeposit && (
        <div id="deposit" className="scroll-mt-24 space-y-3">
          <h3 className={SUBSECTION_TITLE}>{ta("bookingFile.depositTitle")}</h3>
          <BookingDeposit booking={booking} state={state} />
        </div>
      )}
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
      <BookingReturnCharges
        booking={booking}
        state={state}
        canEdit={canCharge}
        proposals={proposals}
      />
      {unsettled && (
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
          {!booking.billedToPartner && canCharge && (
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
      {paid && canCharge && (
        <InvoiceCopyForm action={sendInvoiceCopiesAction.bind(null, booking.id, locale)} />
      )}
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
    </FileFold>
  );
}
