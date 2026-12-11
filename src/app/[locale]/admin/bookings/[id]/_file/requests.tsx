import { getFormatter, getTranslations } from "next-intl/server";
import { ActionButton } from "@/components/admin/action-button";
import { SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { cancellationFeeCents } from "@/lib/cancellation-request";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import type { AdminPermission } from "@/server/roles";
import type { getPendingCancellation } from "@/server/cancellation-requests";
import type { findAgencyOffer } from "@/server/discount-requests";
import {
  applyAgencyOfferAction,
  decideDiscountRequestAction,
} from "@/app/[locale]/admin/discounts/actions";
import { acceptCancellationRequestAction } from "../actions";
import type { BookingFileData } from "./state";

/** What the customer asked (cancellation, discount) and the discount the agency could grant. */
export async function BookingRequests({
  booking,
  cancellationRequest,
  agencyOffer,
  allowed,
}: {
  booking: BookingFileData;
  cancellationRequest: Awaited<ReturnType<typeof getPendingCancellation>>;
  agencyOffer: Awaited<ReturnType<typeof findAgencyOffer>>;
  allowed: (permission: AdminPermission) => boolean;
}) {
  const [ta, format] = await Promise.all([getTranslations("Admin"), getFormatter()]);
  return (
    <>
      {/* The customer asked to cancel: first thing staff sees on the booking. */}
      {cancellationRequest && (
        <section
          id="cancel-request"
          aria-labelledby="cancel-request-title"
          className="border-l-danger bg-background rounded-card shadow-card scroll-mt-24 space-y-3 border border-l-4 p-4 sm:p-5"
        >
          <h2 id="cancel-request-title" className={SECTION_TITLE}>
            {ta("cancelRequest.title")}
          </h2>
          <p>
            {ta("cancelRequest.asked", {
              name: booking.user.name,
              date: formatDateTime(format, cancellationRequest.createdAt),
            })}
          </p>
          {cancellationRequest.message && (
            <blockquote className="border-l-2 pl-3 whitespace-pre-line">
              {cancellationRequest.message}
            </blockquote>
          )}
          <p className="font-medium">
            {ta("cancelRequest.fee", {
              percent: RENTAL_POLICY.cancellationFeePercent,
              fee: formatCents(
                format,
                cancellationFeeCents(cancellationRequest.booking.totalCents),
              ),
            })}
          </p>
          <p className="text-muted text-sm">{ta("cancelRequest.refundNote")}</p>
          {/* Asked in time (CGL art. 11): a right, recorded by staff, never refused. */}
          <div className="flex flex-wrap gap-3">
            <ActionButton
              variant="danger"
              label={ta("cancelRequest.accept")}
              confirm={ta("cancelRequest.acceptConfirm")}
              action={acceptCancellationRequestAction.bind(null, booking.id)}
            />
          </div>
        </section>
      )}
      {/* A customer's discount request: answered right here (owner request), whatever the
            booking's status: payment waits for the answer. */}
      {booking.discountRequests[0] && (
        <section
          id="discount-request"
          aria-labelledby="discount-request-title"
          className="border-l-warning bg-background rounded-card shadow-card scroll-mt-24 space-y-3 border border-l-4 p-4 sm:p-5"
        >
          <h2 id="discount-request-title" className={SECTION_TITLE}>
            {ta("bookingActions.discountRequestTitle")}
          </h2>
          <p className="text-sm">
            {ta("bookingActions.discountRequest", {
              percent: booking.discountRequests[0].percent,
              total: formatCents(format, booking.discountRequests[0].totalCents),
            })}
          </p>
          {allowed("MARKETING") ? (
            <div className="flex flex-wrap gap-3">
              <ActionButton
                variant="primary"
                label={ta("bookingActions.discountAccept")}
                confirm={ta("bookingActions.discountAcceptConfirm")}
                action={decideDiscountRequestAction.bind(
                  null,
                  booking.discountRequests[0].id,
                  true,
                )}
              />
              <ActionButton
                label={ta("bookingActions.discountReject")}
                confirm={ta("bookingActions.discountRejectConfirm")}
                action={decideDiscountRequestAction.bind(
                  null,
                  booking.discountRequests[0].id,
                  false,
                )}
              />
            </div>
          ) : (
            <Link href="/admin/discounts" className="text-link text-sm underline">
              {ta("bookingActions.discountRequestLink")}
            </Link>
          )}
        </section>
      )}
      {/* A discount the booking could get now: the agency may grant it (owner request). */}
      {agencyOffer && !booking.discountRequests[0] && allowed("MARKETING") && (
        <section
          id="discount-offer"
          aria-labelledby="discount-offer-title"
          className="border-l-info bg-background rounded-card shadow-card scroll-mt-24 space-y-3 border border-l-4 p-4 sm:p-5"
        >
          <h2 id="discount-offer-title" className={SECTION_TITLE}>
            {ta("bookingActions.offerTitle")}
          </h2>
          <p className="text-sm">
            {ta("bookingActions.offerLine", {
              percent: agencyOffer.discount.percent,
              total: formatCents(format, agencyOffer.totalCents),
              previous: formatCents(format, agencyOffer.previousTotalCents),
            })}
          </p>
          <ActionButton
            variant="primary"
            label={ta("bookingActions.offerApply")}
            confirm={ta("bookingActions.offerApplyConfirm")}
            action={applyAgencyOfferAction.bind(null, booking.id)}
          />
        </section>
      )}
    </>
  );
}
