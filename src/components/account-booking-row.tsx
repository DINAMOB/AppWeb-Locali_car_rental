import type { ReactNode } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { LineIcon } from "@/components/line-icon";
import { PhaseBadge } from "@/components/status-badge";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { Link } from "@/i18n/navigation";
import { phaseOf } from "@/lib/booking-status";
import { formatCents } from "@/lib/money";
import type { AccountBooking } from "./account-next-booking";

const DAY = { day: "numeric", month: "short", year: "numeric" } as const;

/**
 * Another booking of the customer, on one row. The car's name opens the booking, over the whole
 * row; the button and `footer` (the rating stars) sit above that link (z-10).
 */
export async function AccountBookingRow({
  booking: b,
  now,
  toSign,
  footer,
}: {
  booking: AccountBooking;
  now: Date;
  toSign: boolean;
  footer?: ReactNode;
}) {
  const [t, tp, tc, format] = await Promise.all([
    getTranslations("Account"),
    getTranslations("BookingPhase"),
    getTranslations("Common"),
    getFormatter(),
  ]);
  const phase = phaseOf(b, now);
  const href = `/account/bookings/${b.id}`;
  // Courtesy car (SAV, D76): the price and the invoice are the partner's, not the customer's.
  const invoice = b.billedToPartner ? undefined : b.invoices[0];
  const total = b.billedToPartner ? null : formatCents(format, b.totalCents);
  return (
    <article className="max-md:bg-surface max-md:rounded-card relative px-3 py-3 md:px-0 md:py-4">
      <div className="grid grid-cols-[5.5rem_minmax(0,1fr)_auto] items-center gap-x-3 md:grid-cols-[7.5rem_minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.1fr)_7rem_11rem] md:gap-x-6">
        <VehicleImage src={b.vehicle.imageUrl} kind={b.vehicle.category} sizes="7.5rem" bare />
        <div className="min-w-0">
          <h3 className="font-display text-2xl md:text-[1.75rem]">
            <Link
              href={href}
              className="hover:text-link transition-colors after:absolute after:inset-0"
            >
              {b.vehicle.brand} {b.vehicle.model}
            </Link>
          </h3>
          <p className="text-muted text-sm tabular-nums md:text-[0.9375rem]">
            {b.endAt
              ? format.dateTimeRange(b.startAt, b.endAt, DAY)
              : t("period", {
                  start: format.dateTime(b.startAt, DAY),
                  end: tc("openEnd"),
                })}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 md:hidden">
            <PhaseBadge phase={phase} label={tp(phase)} />
            {total && <span className="font-semibold tabular-nums">{total}</span>}
          </div>
        </div>
        <p className="font-mono text-sm tracking-wide max-md:hidden">{b.reference}</p>
        <div className="max-md:hidden">
          <PhaseBadge phase={phase} label={tp(phase)} />
        </div>
        <p className="text-right font-semibold tabular-nums max-md:hidden">{total}</p>
        <LineIcon name="chevronRight" className="text-muted size-5 md:hidden" />
        <Link
          href={toSign ? `${href}/contract` : invoice ? `/account/invoices/${invoice.id}` : href}
          className={`${toSign ? BUTTON_PRIMARY : BUTTON_SECONDARY} relative z-10 ${toSign ? "max-md:col-span-full max-md:mt-3" : "max-md:hidden"}`}
        >
          {t(toSign ? "signContract" : invoice ? "seeInvoice" : "seeDetail")}
        </Link>
      </div>
      {footer && <div className="relative z-10 mt-3 w-fit">{footer}</div>}
    </article>
  );
}
