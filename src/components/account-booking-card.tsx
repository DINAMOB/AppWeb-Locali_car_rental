import type { ReactNode } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { phaseOf } from "@/lib/booking-status";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import type { listUserBookings } from "@/server/bookings";
import { PhaseBadge } from "./status-badge";
import { BUTTON_PRIMARY, LABEL } from "./ui";
import { VehicleImage } from "./vehicle-image";

type Booking = Awaited<ReturnType<typeof listUserBookings>>[number];

/**
 * A customer's booking, the same card on the dashboard and in "My bookings": the car and its
 * state first, the two moments side by side, then the reference and the total. The whole card
 * opens the booking; the controls inside (contract, `footer`) sit above that link (z-10).
 */
export async function AccountBookingCard({
  booking: b,
  now,
  toSign,
  note,
  footer,
}: {
  booking: Booking;
  now: Date;
  /** The contract waits for the customer's signature: the button leads. */
  toSign: boolean;
  /** A line under the dates, e.g. "Return due on…". */
  note?: ReactNode;
  /** Below the card's content, above its link (the rating stars). */
  footer?: ReactNode;
}) {
  const [t, tp, tc, ts, format] = await Promise.all([
    getTranslations("Account"),
    getTranslations("BookingPhase"),
    getTranslations("Common"),
    getTranslations("Search"),
    getFormatter(),
  ]);
  const phase = phaseOf(b, now);
  const name = `${b.vehicle.brand} ${b.vehicle.model}`;
  return (
    <article className="group rounded-card bg-surface hover:shadow-raised relative flex h-full flex-col border p-4 transition-shadow sm:p-5">
      <div className="flex items-center gap-3 sm:gap-5">
        <div className="w-16 shrink-0 sm:w-28">
          <VehicleImage
            src={b.vehicle.imageUrl}
            kind={b.vehicle.category}
            sizes="(min-width: 640px) 112px, 64px"
            bare
          />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="font-display text-xl leading-tight sm:text-2xl">
            <Link
              href={`/account/bookings/${b.id}`}
              aria-label={`${name}, ${t("bookingLink")}`}
              className="group-hover:text-link transition-colors after:absolute after:inset-0"
            >
              {name}
            </Link>
          </h3>
          <div className="mt-1.5">
            <PhaseBadge phase={phase} label={tp(phase)} />
          </div>
        </div>
        <span aria-hidden="true" className="text-muted group-hover:text-link text-xl">
          →
        </span>
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-3 border-t pt-4 text-sm">
        <div className="min-w-0">
          <dt className={`${LABEL} text-muted`}>{ts("pickup")}</dt>
          <dd className="mt-1 tabular-nums">{formatDateTime(format, b.startAt)}</dd>
        </div>
        <div className="min-w-0">
          <dt className={`${LABEL} text-muted`}>{ts("return")}</dt>
          <dd className="mt-1 tabular-nums">
            {b.endAt ? formatDateTime(format, b.endAt) : tc("openEnd")}
          </dd>
        </div>
      </dl>
      {note && <div className="mt-3 text-sm font-medium">{note}</div>}

      <div className="mt-auto flex items-end justify-between gap-3 pt-4">
        <p className="text-muted font-mono text-xs tracking-widest">{b.reference}</p>
        <p className="font-display text-2xl tabular-nums">{formatCents(format, b.totalCents)}</p>
      </div>

      {toSign && (
        <Link
          href={`/account/bookings/${b.id}/contract`}
          className={`${BUTTON_PRIMARY} relative z-10 mt-4 w-full justify-center sm:w-auto sm:self-start`}
        >
          {t("signContract")}
        </Link>
      )}
      {footer && <div className="relative z-10 mt-4 border-t pt-4">{footer}</div>}
    </article>
  );
}
