import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Plate } from "@/components/admin/agenda-parts";
import { FileFold } from "@/components/admin/file-fold";
import { PhoneFold } from "@/components/admin/phone-fold";
import { ScanSection } from "@/components/admin/scan-section";
import { LineIcon } from "@/components/line-icon";
import { RentalPlaces } from "@/components/rental-places";
import { Link } from "@/i18n/navigation";
import type { CANCEL_REASONS } from "@/lib/admin-action";
import { formatDateTime } from "@/lib/date-format";
import { agencyToday } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { optionTotalCents } from "@/lib/rental-options";
import { rentalDays } from "@/lib/rental-search";
import type { getRentalPlaces } from "@/server/contracts";
import { PANEL_CLASS, type BookingFileData, type BookingState } from "./state";
import { getWhen } from "./when";

type Places = Awaited<ReturnType<typeof getRentalPlaces>>;

/**
 * Which car, who, when and where, said once (owner request 2026-12-31): the car and the customer
 * open their own page, where the rest of their details is.
 */
export async function BookingSummary({
  booking,
  places,
  now,
  fleet,
}: {
  booking: BookingFileData;
  places: Places;
  now: Date;
  /** May open the vehicle page (FLEET): else the car's name without a link (no 404). */
  fleet: boolean;
}) {
  const [ta, tc, format] = await Promise.all([
    getTranslations("Admin.bookingFile"),
    getTranslations("Common"),
    getFormatter(),
  ]);
  const today = agencyToday(now);
  const moment = (d: Date | null) =>
    d === null
      ? tc("openEnd")
      : agencyToday(d) === today
        ? ta("todayAt", { time: format.dateTime(d, { timeStyle: "short", hourCycle: "h23" }) })
        : format.dateTime(d, {
            weekday: "long",
            day: "numeric",
            month: "long",
            hour: "2-digit",
            minute: "2-digit",
            hourCycle: "h23",
          });
  const planned = booking.plannedEndAt && (
    <p className="text-muted text-sm">
      {ta("plannedEnd", { date: formatDateTime(format, booking.plannedEndAt) })}
    </p>
  );
  const { user, vehicle } = booking;
  const LINK = "inline-flex min-h-11 items-center underline underline-offset-4 hover:no-underline";
  const car = (
    <span className="text-lg font-semibold">
      {fleet ? (
        <Link href={`/admin/vehicles/${vehicle.id}`} className={LINK}>
          {vehicle.brand} {vehicle.model}
        </Link>
      ) : (
        `${vehicle.brand} ${vehicle.model}`
      )}
    </span>
  );
  const customer = (
    <div className="flex flex-wrap items-center gap-x-4">
      <Link href={`/admin/users/${user.id}`} className={`${LINK} font-medium`}>
        {user.name}
      </Link>
      {user.phone && (
        <a
          href={`tel:${user.phone.replace(/[^+\d]/g, "")}`}
          className={`${LINK} text-link gap-1.5 tabular-nums`}
        >
          <LineIcon name="phone" className="size-4.5" />
          {user.phone}
        </a>
      )}
      {/* Said nowhere else on this page: they change who drives and the deposit. */}
      {booking.driverName && booking.driverName !== user.name && (
        <span>
          <span className="text-muted">{ta("driver")}</span> {booking.driverName}
        </span>
      )}
      {booking.youngDriver && (
        <span className="text-warning font-semibold">{ta("youngDriver")}</span>
      )}
    </div>
  );
  const line = <span aria-hidden="true" className="bg-line h-px flex-1" />;
  return (
    <>
      <div className={`${PANEL_CLASS} space-y-3 max-md:hidden lg:px-6`}>
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b pb-3">
          <span className="flex items-center gap-3">
            {car}
            <Plate large>{vehicle.plate}</Plate>
          </span>
          {customer}
        </div>
        <div className="flex items-center gap-x-8">
          <dl className="flex flex-1 items-center gap-x-8">
            <div>
              <dt className="text-muted text-[0.9375rem]">{ta("departure")}</dt>
              <dd className="text-lg font-semibold first-letter:uppercase">
                {moment(booking.startAt)}
              </dd>
            </div>
            <div className="flex flex-1 items-center gap-3">
              {line}
              {booking.endAt && (
                <dd className="font-semibold whitespace-nowrap">
                  {ta("days", { count: rentalDays(booking.startAt, booking.endAt) })}
                </dd>
              )}
              {line}
            </div>
            <div>
              <dt className="text-muted text-[0.9375rem]">{ta("return")}</dt>
              <dd className="text-lg font-semibold first-letter:uppercase">
                {moment(booking.endAt)}
              </dd>
            </div>
          </dl>
          <div className="flex max-w-72 items-center gap-2.5 border-l pl-6">
            <LineIcon name="pin" className="text-muted" />
            <div>
              <RentalPlaces places={places} />
              {planned}
            </div>
          </div>
        </div>
      </div>
      <div className={`${PANEL_CLASS} space-y-1.5 md:hidden`}>
        <p className="flex items-center justify-between gap-3">
          {car}
          <Plate large>{vehicle.plate}</Plate>
        </p>
        <p>
          <span className="font-semibold first-letter:uppercase">{moment(booking.startAt)}</span>
          {ta("untilReturn", { date: moment(booking.endAt) })}
        </p>
        {customer}
        <RentalPlaces places={places} />
        {planned}
      </div>
    </>
  );
}

/** Why the booking was cancelled. */
export async function BookingCancelled({ booking }: { booking: BookingFileData }) {
  if (!booking.cancelledAt || !booking.cancelReason) return null;
  const [ta, tr, format] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Reasons"),
    getFormatter(),
  ]);
  return (
    <p role="note" className="border-danger border-l-4 py-2 pl-4 text-sm">
      {ta("bookingActions.cancelledOn", {
        date: formatDateTime(format, booking.cancelledAt),
        reason: tr(`cancel.${booking.cancelReason as (typeof CANCEL_REASONS)[number]}`),
      })}
      {booking.cancelNote && (
        <span className="block whitespace-pre-line">{booking.cancelNote}</span>
      )}
    </p>
  );
}

/** Courtesy car: the partner's order, its numbers and its photo (D40). */
export async function BookingPartnerOrder({ booking }: { booking: BookingFileData }) {
  if (!booking.billedToPartner) return null;
  const ta = await getTranslations("Admin.bookingFile");
  const order = booking.serviceOrderNumber;
  return (
    <FileFold
      id="partner-order"
      title={ta("partnerOrderTitle")}
      aside={order ?? ta("stepTodo")}
      tone={order ? "plain" : "warning"}
      open={!order}
    >
      {order ? (
        <dl>
          <Row term={ta("missing.plate")}>{booking.partnerVehiclePlate}</Row>
          {booking.partnerRepairOrder && (
            <Row term={ta("missing.repairOrder")}>{booking.partnerRepairOrder}</Row>
          )}
        </dl>
      ) : (
        <p className="text-[0.9375rem]">{ta("partnerWaiting")}</p>
      )}
      <ScanSection kind="SERVICE_ORDER" targetId={booking.id} bare />
    </FileFold>
  );
}

/** Photos kept with the booking (D41). The licence's is in its step until the keys go out. */
export async function BookingPapers({
  booking,
  state,
}: {
  booking: BookingFileData;
  state: BookingState;
}) {
  const t = await getTranslations("Scans");
  const inStep = state.active && !state.pickedUp;
  if (inStep) {
    return (
      <FileFold id="driver-papers" title={t("kinds.IDENTITY_DOCUMENT.title")}>
        <ScanSection kind="IDENTITY_DOCUMENT" targetId={booking.id} bare />
      </FileFold>
    );
  }
  return (
    <FileFold id="driver-papers" title={t("driverPapers.title")}>
      <div className="grid gap-5 md:grid-cols-2">
        <ScanSection kind="DRIVER_LICENSE" targetId={booking.id} />
        <ScanSection kind="IDENTITY_DOCUMENT" targetId={booking.id} />
      </div>
    </FileFold>
  );
}

function Row({ term, children, strong }: { term: string; children: ReactNode; strong?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1 text-[0.9375rem]">
      <dt className={strong ?? "text-muted"}>{term}</dt>
      <dd className={`text-right tabular-nums ${strong ?? "font-medium"}`}>{children}</dd>
    </div>
  );
}

/** Beside the steps: how much, and the notes. */
export async function BookingSide({
  booking,
  state,
}: {
  booking: BookingFileData;
  state: BookingState;
}) {
  const [ta, format, when] = await Promise.all([
    getTranslations("Admin"),
    getFormatter(),
    getWhen(),
  ]);
  const days = booking.endAt && rentalDays(booking.startAt, booking.endAt);
  const optionLines = (d: number) =>
    booking.options.map((o) => ({ name: o.name, cents: optionTotalCents(o, d) }));
  // The rental alone: the total less what is listed beside it (never days × rate, see pricing).
  const rentalFor = (d: number) =>
    booking.totalCents +
    booking.discountCents -
    booking.deliveryFeeCents -
    optionLines(d).reduce((sum, o) => sum + o.cents, 0);
  // Days the total was made of: the dates may have moved since (early return at the same price,
  // extension billed apart). Not found: no number of days is claimed.
  const planned = booking.plannedEndAt && rentalDays(booking.startAt, booking.plannedEndAt);
  const longest = Math.max(days ?? 0, planned ?? 0);
  const billedDays = [days ?? 0, ...Array.from({ length: longest }, (_, i) => longest - i)].find(
    (d) => d > 0 && rentalFor(d) === d * booking.dailyRateCents,
  );
  const options = optionLines(billedDays ?? days ?? 1);
  const rentalCents = rentalFor(billedDays ?? days ?? 1);
  const dueCents = state.rentalTotalCents - state.paidCents;
  const cents = (c: number) => formatCents(format, c);
  const notes = booking.flightNumber || booking.customerNote;

  return (
    <aside className="space-y-3 md:space-y-5 xl:col-start-2 xl:row-span-2 xl:row-start-1">
      <PhoneFold
        title={ta("bookingFile.amounts")}
        aside={
          booking.billedToPartner
            ? cents(state.rentalTotalCents)
            : dueCents > 0
              ? ta("bookingFile.toPay", { amount: cents(dueCents) })
              : cents(state.rentalTotalCents)
        }
      >
        <dl>
          <Row
            term={
              billedDays
                ? ta("bookingFile.rentalLine", {
                    count: billedDays,
                    rate: cents(booking.dailyRateCents),
                  })
                : ta("bookingFile.rentalOpen", { rate: cents(booking.dailyRateCents) })
            }
          >
            {cents(rentalCents)}
          </Row>
          {options.map((o) => (
            <Row key={o.name} term={o.name}>
              {cents(o.cents)}
            </Row>
          ))}
          {booking.deliveryFeeCents > 0 && (
            <Row term={ta("bookingFile.deliveryLine")}>{cents(booking.deliveryFeeCents)}</Row>
          )}
          {booking.discountPercent !== null && (
            <Row term={ta("bookingFile.discountLine", { percent: booking.discountPercent })}>
              {cents(-booking.discountCents)}
            </Row>
          )}
          {state.rentalTotalCents !== booking.totalCents && (
            <Row term={ta("bookingFile.otherLine")}>
              {cents(state.rentalTotalCents - booking.totalCents)}
            </Row>
          )}
          <div className="mt-1.5 border-t pt-1.5">
            <Row term={ta("bookingFile.totalLine")} strong="text-[1.0625rem] font-semibold">
              {cents(state.rentalTotalCents)}
            </Row>
          </div>
          {!booking.billedToPartner && (
            <>
              <Row term={ta("bookingFile.paidLine")}>{cents(state.paidCents)}</Row>
              {dueCents !== 0 && booking.status !== "CANCELLED" && (
                <Row
                  term={ta(dueCents > 0 ? "bookingFile.dueLine" : "bookingFile.refundLine")}
                  strong="text-warning font-semibold"
                >
                  {cents(Math.abs(dueCents))}
                </Row>
              )}
              <Row term={ta("bookingFile.depositTitle")}>{cents(booking.depositCents)}</Row>
            </>
          )}
        </dl>
        {booking.dailyRateNote && (
          <p className="text-muted mt-2 text-sm">
            {ta("bookingFile.negotiatedRate", { note: booking.dailyRateNote })}
          </p>
        )}
        {booking.deliveryUnverified && (
          <p className="text-muted mt-2 text-sm">{ta("bookingFile.deliveryUnverified")}</p>
        )}
      </PhoneFold>

      {notes && (
        <section className={PANEL_CLASS} aria-labelledby="booking-notes">
          <h2 id="booking-notes" className="text-muted text-[0.9375rem] font-semibold">
            {ta("bookingFile.notes")}
          </h2>
          <dl className="mt-2 space-y-1">
            {booking.flightNumber && (
              <Row term={ta("bookingFile.flightNumber")}>
                <span className="font-mono">{booking.flightNumber}</span>
              </Row>
            )}
            {booking.customerNote && (
              <div className="text-[0.9375rem]">
                <dt className="text-muted">{ta("bookingFile.customerNote")}</dt>
                <dd className="whitespace-pre-line">{booking.customerNote}</dd>
              </div>
            )}
          </dl>
        </section>
      )}
      <p className="text-muted px-1 text-sm">
        {ta("bookingFile.issuedOn", { date: when(booking.createdAt) })}
        {booking.createdByStaffName && <> · {booking.createdByStaffName}</>}
      </p>
    </aside>
  );
}
