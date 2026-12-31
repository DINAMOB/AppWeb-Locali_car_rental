import { getFormatter, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { PANEL } from "@/components/admin/console-panel";
import { LateReturn } from "@/components/admin/late-return";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { agencyToday } from "@/lib/fleet-care";
import { endOrOpen, knownEnd } from "@/lib/open-end";
import { planningBounds, type PlanningParams } from "@/lib/planning";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { agencyDateTime } from "@/lib/rental-search";
import { FleetLink } from "./fleet-link";
import { isBack, isOut, type PlanningRow } from "./rows";

type Line = {
  key: string;
  time: string | null;
  car: PlanningRow;
  detail: string | null;
  state: string;
  tone: string;
  href: string;
  linked: boolean;
};

/**
 * The planning on a phone: one day, in the order staff needs it. Cars late, then the day's
 * departures and returns, what stays in, and what is free in the evening.
 */
export async function PlanningDay({
  params,
  rows,
  now,
  fleet,
}: {
  params: PlanningParams;
  rows: PlanningRow[];
  now: Date;
  fleet: boolean;
}) {
  const [t, tap, format] = await Promise.all([
    getTranslations("Planning"),
    getTranslations("Appointments"),
    getFormatter(),
  ]);
  const { from, to } = planningBounds(params.day, 1);
  const within = (d: Date | null) => d !== null && d >= from && d < to;
  const time = (d: Date) => format.dateTime(d, { timeStyle: "short", hourCycle: "h23" });
  const isToday = params.day === agencyToday(now);
  const all = rows.flatMap((car) => car.bookings.map((b) => ({ car, b })));

  const late = isToday ? all.filter(({ b }) => isOut(b) && b.endAt !== null && b.endAt < now) : [];
  const departures = all
    .filter(({ b }) => within(b.startAt))
    .sort((x, y) => x.b.startAt.getTime() - y.b.startAt.getTime())
    .map(({ car, b }): Line => {
      const state = isBack(b)
        ? "COMPLETED"
        : isOut(b)
          ? "OUT"
          : (b.status as "PENDING" | "CONFIRMED");
      return {
        key: b.id,
        time: time(b.startAt),
        car,
        detail: b.user.name,
        state: t(`state.${state}`),
        tone: state === "PENDING" ? "text-warning" : state === "CONFIRMED" ? "text-info" : "",
        href: `/admin/bookings/${b.id}`,
        linked: true,
      };
    });
  const returns = all
    .filter(({ b }) => within(b.endAt))
    .sort((x, y) => x.b.endAt!.getTime() - y.b.endAt!.getTime())
    .map(({ car, b }): Line => {
      const lateNow = isOut(b) && b.endAt! < now;
      return {
        key: b.id,
        time: time(b.endAt!),
        car,
        detail: b.user.name,
        state: isBack(b)
          ? t("givenBack")
          : lateNow
            ? t("state.OVERDUE")
            : t(`state.${isOut(b) ? "OUT" : (b.status as "PENDING" | "CONFIRMED")}`),
        tone: isBack(b) ? "text-success" : lateNow ? "text-danger" : "",
        href: `/admin/bookings/${b.id}`,
        linked: true,
      };
    });
  const kept = rows.flatMap((car): Line[] => [
    ...car.appointments
      .filter((a) => a.startAt < to && a.endAt > from)
      .map((a) => ({
        key: a.id,
        time: null,
        car,
        detail: !knownEnd(a.endAt)
          ? t("garageOpen", { kind: tap(`kind.${a.kind}`) })
          : t("garageUntil", {
              kind: tap(`kind.${a.kind}`),
              date: format.dateTime(a.endAt, {
                weekday: "short",
                day: "numeric",
                month: "short",
                hour: "2-digit",
                minute: "2-digit",
                hourCycle: "h23",
              }),
            }),
        state: t("state.GARAGE"),
        tone: "text-warning",
        href: `/admin/vehicles/${car.id}?tab=calendar`,
        linked: fleet,
      })),
    ...(car.blocked && !car.bookings.some(isOut) && to > now
      ? [
          {
            key: `hold-${car.id}`,
            time: null,
            car,
            detail: car.blocked,
            state: t("state.HOLD"),
            tone: "text-danger",
            href: `/admin/vehicles/${car.id}`,
            linked: fleet,
          },
        ]
      : []),
  ]);
  // Free once the counter closes: nothing holds the car at that hour.
  const evening = agencyDateTime(params.day, `${RENTAL_POLICY.nightStartHour}:00`)!;
  const free = rows.filter(
    (car) =>
      car.active &&
      !car.blocked &&
      // Out past its return: nobody knows when it comes back, whatever the day shown.
      !car.bookings.some((b) => isOut(b) && b.startAt <= evening && endOrOpen(b.endAt) < now) &&
      !car.bookings.some(
        (b) => !isBack(b) && b.startAt <= evening && endOrOpen(b.endAt) > evening,
      ) &&
      !car.appointments.some((a) => a.startAt <= evening && a.endAt > evening),
  );

  const block = (icon: LineIconName, title: string, lines: Line[]): ReactNode => (
    <section className={`${PANEL} overflow-hidden`}>
      <h3 className="flex items-center gap-3 px-4 py-3 text-lg font-semibold">
        <LineIcon name={icon} className="size-5.5" />
        <span className="flex-1">{title}</span>
        <span className="tabular-nums">{lines.length}</span>
      </h3>
      {lines.length > 0 && (
        <ul className="divide-y border-t">
          {lines.map((l) => (
            <li
              key={l.key}
              className="relative grid grid-cols-[3.25rem_minmax(0,1fr)_auto] items-center gap-x-2 px-4 py-2.5"
            >
              <span className="text-lg font-semibold tabular-nums">{l.time}</span>
              <div className="min-w-0">
                <FleetLink
                  allowed={l.linked}
                  href={l.href}
                  className="font-semibold after:absolute after:inset-0"
                >
                  {l.car.brand} {l.car.model}
                </FleetLink>
                <p className="text-muted text-[0.9375rem]">{l.detail}</p>
                <p className={`text-[0.9375rem] font-semibold ${l.tone}`}>{l.state}</p>
              </div>
              <span className="font-mono">{l.car.plate}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );

  return (
    <section aria-labelledby="planning-day" data-tour="planning-day" className="space-y-3">
      <h2 id="planning-day" className="text-lg font-semibold first-letter:uppercase">
        {format.dateTime(agencyDateTime(params.day, "12:00")!, {
          weekday: "long",
          day: "numeric",
          month: "long",
        })}
      </h2>
      {late.map(({ car, b }) => (
        <LateReturn
          key={b.id}
          booking={{ id: b.id, reference: b.reference, vehicle: car, customer: b.user }}
          dueAt={b.endAt!}
          now={now}
        />
      ))}
      {block("out", t("departures"), departures)}
      {block("back", t("returns"), returns)}
      {kept.length > 0 && block("wrench", t("kept"), kept)}
      <details className={`${PANEL} group`}>
        <summary className="flex min-h-13 cursor-pointer list-none items-center gap-3 px-4 text-lg font-semibold [&::-webkit-details-marker]:hidden">
          <LineIcon name="check" className="text-success size-5.5" />
          <span className="flex-1">{t("freeEvening")}</span>
          <span className="tabular-nums">{free.length}</span>
          <LineIcon
            name="chevronDown"
            className="size-5 transition-transform group-open:rotate-180"
          />
        </summary>
        <ul className="divide-y border-t">
          {free.map((car) => (
            <li key={car.id} className="relative flex items-center justify-between gap-3 px-4 py-3">
              <FleetLink
                allowed={fleet}
                href={`/admin/vehicles/${car.id}`}
                className="font-semibold after:absolute after:inset-0"
              >
                {car.brand} {car.model}
              </FleetLink>
              <span className="font-mono">{car.plate}</span>
            </li>
          ))}
        </ul>
      </details>
    </section>
  );
}
