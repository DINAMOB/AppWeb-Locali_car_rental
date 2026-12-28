import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { Plate } from "@/components/admin/agenda-parts";
import { ClientEmail } from "@/components/admin/client-email";
import { FileFold } from "@/components/admin/file-fold";
import { PhoneFold } from "@/components/admin/phone-fold";
import { ScanSection } from "@/components/admin/scan-section";
import { LineIcon } from "@/components/line-icon";
import { RentalPlaces } from "@/components/rental-places";
import { BUTTON_SECONDARY } from "@/components/ui";
import { VehicleImage } from "@/components/vehicle-image";
import { Link } from "@/i18n/navigation";
import type { CANCEL_REASONS } from "@/lib/admin-action";
import { hasRealEmail } from "@/lib/client-email";
import { formatDateTime } from "@/lib/date-format";
import { fullYears } from "@/lib/driver";
import { agencyToday } from "@/lib/fleet-care";
import { formatCents } from "@/lib/money";
import { optionTotalCents } from "@/lib/rental-options";
import { rentalDays } from "@/lib/rental-search";
import type { getRentalPlaces } from "@/server/contracts";
import { PANEL_CLASS, type BookingFileData, type BookingState } from "./state";
import { getWhen } from "./when";

/** Whole years from a calendar day (midnight UTC) to today at the agency. */
const yearsSince = (d: Date, today: string) => fullYears(d.toISOString().slice(0, 10), today);

type Places = Awaited<ReturnType<typeof getRentalPlaces>>;

/** When and where, on one line; phones: the car and its plate first, what one goes out to find. */
export async function BookingSummary({
  booking,
  places,
  now,
}: {
  booking: BookingFileData;
  places: Places;
  now: Date;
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
  const line = <span aria-hidden="true" className="bg-line h-px flex-1" />;
  return (
    <>
      <div className={`${PANEL_CLASS} flex items-center gap-x-8 max-md:hidden lg:px-6`}>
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
      <div className={`${PANEL_CLASS} space-y-1.5 md:hidden`}>
        <p className="flex items-center justify-between gap-3">
          <span className="text-lg font-semibold">
            {booking.vehicle.brand} {booking.vehicle.model}
          </span>
          <Plate large>{booking.vehicle.plate}</Plate>
        </p>
        <p>
          <span className="font-semibold first-letter:uppercase">{moment(booking.startAt)}</span>
          {ta("untilReturn", { date: moment(booking.endAt) })}
        </p>
        <p className="text-muted">{booking.user.name}</p>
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

/** Beside the steps: who, which car, how much. */
export async function BookingSide({
  booking,
  state,
  mileageKm,
  now,
  fleet,
}: {
  booking: BookingFileData;
  state: BookingState;
  /** Last odometer reading known; null: none. */
  mileageKm: number | null;
  now: Date;
  /** May open the vehicle page (FLEET): else the car's name without a link (no 404). */
  fleet: boolean;
}) {
  const [ta, t, format, when] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("FleetCare"),
    getFormatter(),
    getWhen(),
  ]);
  const { user, vehicle } = booking;
  const dayOf = (d: Date) => format.dateTime(d, { dateStyle: "long", timeZone: "UTC" });
  const today = agencyToday(now);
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

      <PhoneFold title={ta("bookingFile.customer")} aside={user.name}>
        <p className="text-lg font-semibold">
          <Link href={`/admin/users/${user.id}`} className="underline-offset-4 hover:underline">
            {user.name}
          </Link>
        </p>
        <div className="mt-3 flex gap-2 [&>*]:flex-1 [&>*]:px-2">
          {user.phone && (
            <a href={`tel:${user.phone.replace(/[^+\d]/g, "")}`} className={BUTTON_SECONDARY}>
              <LineIcon name="phone" className="size-5" />
              {ta("bookingFile.call")}
            </a>
          )}
          {hasRealEmail(user.email) && (
            <a href={`mailto:${user.email}`} className={BUTTON_SECONDARY}>
              <LineIcon name="mail" className="size-5" />
              {ta("bookingFile.write")}
            </a>
          )}
        </div>
        <dl className="mt-3">
          {user.phone && <Row term={ta("bookingFile.phone")}>{user.phone}</Row>}
          {user.birthDate && (
            <Row term={ta("bookingFile.age")}>
              {ta("bookingFile.years", { count: yearsSince(user.birthDate, today) })}
            </Row>
          )}
          {user.licenseIssuedOn && (
            <Row term={ta("bookingFile.licenseSince")}>
              {ta("bookingFile.years", { count: yearsSince(user.licenseIssuedOn, today) })}
            </Row>
          )}
          {booking.youngDriver && (
            <Row term={ta("bookingFile.driverKind")} strong="text-warning font-semibold">
              {ta("bookingFile.youngDriver")}
            </Row>
          )}
          {booking.driverName && booking.driverName !== user.name && (
            <Row term={ta("bookingFile.driver")}>{booking.driverName}</Row>
          )}
        </dl>
        <p className="text-muted mt-1 text-sm break-all">
          <ClientEmail email={user.email} />
        </p>
      </PhoneFold>

      <PhoneFold title={ta("bookingFile.vehicle")} aside={vehicle.plate}>
        <div className="flex items-center gap-4">
          <div className="w-24 shrink-0">
            <VehicleImage src={vehicle.imageUrl} sizes="6rem" kind={vehicle.category} />
          </div>
          <div className="space-y-1.5">
            <p className="text-lg leading-tight font-semibold">
              {fleet ? (
                <Link
                  href={`/admin/vehicles/${vehicle.id}`}
                  className="underline-offset-4 hover:underline"
                >
                  {vehicle.brand} {vehicle.model}
                </Link>
              ) : (
                `${vehicle.brand} ${vehicle.model}`
              )}
            </p>
            <Plate large>{vehicle.plate}</Plate>
          </div>
        </div>
        <dl className="mt-3">
          {/* 0: nobody read it yet. */}
          {mileageKm !== null && mileageKm > 0 && (
            <Row term={t("tiles.odometer")}>{t("km", { km: format.number(mileageKm) })}</Row>
          )}
          {vehicle.technicalInspectionDueOn && (
            <Row term={t("tiles.inspection")}>{dayOf(vehicle.technicalInspectionDueOn)}</Row>
          )}
        </dl>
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
