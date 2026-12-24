import type { ReactNode } from "react";
import { getFormatter, getTranslations } from "next-intl/server";
import { LineIcon } from "@/components/line-icon";
import { PhaseBadge } from "@/components/status-badge";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { Link } from "@/i18n/navigation";
import { phaseOf } from "@/lib/booking-status";
import { agencyDay } from "@/lib/driver";
import { formatCents } from "@/lib/money";
import { agencyDayAndTime } from "@/lib/rental-search";
import type { listUserBookings } from "@/server/bookings";

export type AccountBooking = Awaited<ReturnType<typeof listUserBookings>>[number];

const DAY = 86_400_000;

/**
 * The rental that matters now, large: when, which car, the two moments, what is left to pay and
 * what can be done. `toSign`: the contract waits for the customer, signing leads.
 */
export async function AccountNextBooking({
  booking: b,
  now,
  toSign,
  hasContract,
  canExtend,
  canCancel,
}: {
  booking: AccountBooking;
  now: Date;
  toSign: boolean;
  hasContract: boolean;
  canExtend: boolean;
  canCancel: boolean;
}) {
  const [t, tp, tc, format] = await Promise.all([
    getTranslations("Account"),
    getTranslations("BookingPhase"),
    getTranslations("Common"),
    getFormatter(),
  ]);
  const phase = phaseOf(b, now);
  const late = phase === "overdue";
  const out = late || phase === "ongoing" || phase === "returnToday";
  const target = out ? b.endAt : b.startAt;
  const days = target
    ? Math.round((Date.parse(agencyDay(target)) - Date.parse(agencyDay(now))) / DAY)
    : null;
  const when =
    late || phase === "noShow" || days === null || days < 0
      ? tp(phase)
      : t(out ? "next.return" : "next.pickup", { days });
  const paidCents = b.payments.reduce((sum, p) => sum + p.amountCents, 0);
  const dueCents = b.totalCents - paidCents;
  const href = `/account/bookings/${b.id}`;
  const name = `${b.vehicle.brand} ${b.vehicle.model}`;
  const moment = (label: string, at: Date | null): ReactNode => (
    <div>
      <dt className="text-muted text-sm sm:text-[0.9375rem]">{label}</dt>
      <dd className="mt-0.5 leading-snug font-semibold tabular-nums first-letter:uppercase sm:text-xl">
        {at ? (
          <>
            {format.dateTime(at, { weekday: "short", day: "numeric", month: "short" })}
            <br />
            {agencyDayAndTime(at).time}
          </>
        ) : (
          tc("openEnd")
        )}
      </dd>
    </div>
  );

  return (
    <article className="bg-surface rounded-panel grid gap-x-10 p-4 sm:p-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:p-10">
      <div className="max-sm:grid max-sm:grid-cols-[minmax(0,1fr)_9rem] max-sm:items-center max-sm:gap-2">
        <div>
          <p
            role={late ? "alert" : undefined}
            className={`flex items-center gap-2 font-semibold sm:text-lg ${late ? "text-danger" : "text-link"}`}
          >
            {late && <LineIcon name="alert" />}
            <span>{when}</span>
          </p>
          <h2 className="font-display mt-1 text-[2rem] sm:text-[clamp(2.75rem,1.5rem+2.8vw,4.25rem)]">
            <Link href={href} className="hover:text-link transition-colors">
              {name}
            </Link>
          </h2>
        </div>
        <VehicleImage
          src={b.vehicle.imageUrl}
          kind={b.vehicle.category}
          sizes="(min-width: 1024px) 34vw, (min-width: 640px) 80vw, 9rem"
          bare
        />
      </div>

      <div className="flex flex-col justify-center">
        <p className="flex flex-wrap items-center gap-x-4 gap-y-2 max-sm:mt-3">
          <PhaseBadge phase={phase} label={tp(phase)} />
          <span className="font-mono text-[0.9375rem] tracking-wide">{b.reference}</span>
        </p>
        <dl className="mt-4 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-t pt-4 sm:mt-6 sm:border-t-0 sm:pt-0">
          {moment(t("next.start"), b.startAt)}
          <LineIcon name="arrowRight" className="text-muted" />
          {moment(t("next.end"), b.endAt)}
        </dl>
        {/* Courtesy car (SAV): the partner pays, the customer owes nothing. */}
        {!b.billedToPartner && (
          <div className="mt-4 flex items-center justify-between gap-4 border-t pt-4 sm:mt-6 sm:border-b sm:pb-5">
            <p className="text-[0.9375rem]">
              {t(dueCents <= 0 ? "next.paid" : paidCents > 0 ? "next.due" : "next.toPay")}
              {b.depositCents > 0 && (
                <span className="text-muted block max-sm:hidden">
                  {t("next.deposit", { amount: formatCents(format, b.depositCents) })}
                </span>
              )}
            </p>
            <p className="font-display text-[2rem] leading-none tabular-nums sm:text-[2.75rem]">
              {formatCents(format, dueCents > 0 ? dueCents : b.totalCents)}
            </p>
          </div>
        )}
        <div className="mt-4 flex flex-wrap gap-2.5 sm:mt-5 sm:gap-3 [&>a]:max-sm:flex-1 [&>a]:max-sm:px-3">
          {toSign ? (
            <Link href={`${href}/contract`} className={BUTTON_PRIMARY}>
              <LineIcon name="pencil" className="size-5" />
              {t("signContract")}
            </Link>
          ) : (
            canExtend && (
              <Link href={{ pathname: href, hash: "extension" }} className={BUTTON_PRIMARY}>
                <LineIcon name="extend" className="size-5" />
                {t("next.extend")}
              </Link>
            )
          )}
          {hasContract && !toSign ? (
            <Link href={`${href}/contract`} className={BUTTON_SECONDARY}>
              <LineIcon name="document" className="size-5" />
              {t("next.contract")}
            </Link>
          ) : (
            <Link href={href} className={BUTTON_SECONDARY}>
              {t("bookingLink")}
            </Link>
          )}
          {canCancel && (
            <Link
              href={{ pathname: href, query: { cancel: "1" }, hash: "cancel" }}
              className={`${BUTTON_SECONDARY} max-sm:hidden`}
            >
              {t("next.cancel")}
            </Link>
          )}
        </div>
      </div>
    </article>
  );
}
