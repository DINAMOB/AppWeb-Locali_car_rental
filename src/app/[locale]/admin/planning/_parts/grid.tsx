import { getFormatter, getTranslations } from "next-intl/server";
import { Fragment, type CSSProperties } from "react";
import { PANEL } from "@/components/admin/console-panel";
import { LineIcon } from "@/components/line-icon";
import { ScrollX } from "@/components/scroll-x";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { agencyToday } from "@/lib/fleet-care";
import { lateParts } from "@/lib/late";
import { endOrOpen, knownEnd } from "@/lib/open-end";
import {
  assignLanes,
  isWeekend,
  planningBar,
  planningBounds,
  planningDays,
  type PlanningParams,
} from "@/lib/planning";
import { agencyDateTime } from "@/lib/rental-search";
import { BAR, type BarState } from "./bar";
import { FleetLink } from "./fleet-link";
import { isOut, type PlanningRow } from "./rows";

const DAY_MS = 86_400_000;
/** Free days needed after a late car's bar to write how late it is beside it. */
const LATE_LABEL_DAYS = 3;

/** One row a car, one column a day, bars at their hours, an orange line for now. */
export async function PlanningGrid({
  params,
  rows: vehicles,
  now,
  fleet,
  discountsOf,
}: {
  params: PlanningParams;
  rows: PlanningRow[];
  now: Date;
  /** May open the vehicle pages. */
  fleet: boolean;
  discountsOf: (v: PlanningRow) => { percent: number; name: string }[];
}) {
  const [t, tap, tc, format] = await Promise.all([
    getTranslations("Planning"),
    getTranslations("Appointments"),
    getTranslations("Common"),
    getFormatter(),
  ]);
  const days = planningDays(params.start, params.days);
  const window = planningBounds(params.start, params.days);
  const today = agencyToday(now);
  // Midday agency time: formatted in Indian/Reunion, the date cannot shift.
  const noon = (day: string) => agencyDateTime(day, "12:00")!;
  const when = (d: Date | null) => formatDateTime(format, d ?? tc("openEnd"));

  const lateText = (dueAt: Date) => {
    const { unit, count } = lateParts(dueAt, now);
    return t(`late.${unit}`, { count });
  };

  const laidOut = await Promise.all(
    vehicles.map(async (v) => {
      const name = `${v.brand} ${v.model} (${v.plate})`;
      const bookings = await Promise.all(
        v.bookings.map(async (b) => {
          const out = isOut(b);
          // No end yet (courtesy car, SAV): drawn to the edge of the window. Still out after its
          // planned return: drawn up to now, in red.
          const overdue = out && b.endAt !== null && b.endAt < now;
          const box = planningBar(params, b.startAt, overdue ? now : endOrOpen(b.endAt));
          if (!box) return null;
          const state: BarState = overdue ? "OVERDUE" : out ? "OUT" : (b.status as BarState);
          const late = overdue && b.endAt ? lateText(b.endAt) : null;
          return {
            key: b.id,
            box,
            state,
            late,
            text: b.user.name,
            href: `/admin/bookings/${b.id}`,
            linked: true,
            // The vehicle first: off screen the row is not seen, only read.
            label: [
              name,
              t("bar", {
                reference: b.reference,
                customer: b.user.name,
                status: t(`state.${state}`),
                start: when(b.startAt),
                end: when(b.endAt),
              }),
              late,
              box.clippedStart && t("startsBefore"),
              box.clippedEnd && t("endsAfter"),
            ]
              .filter(Boolean)
              .join(" · "),
          };
        }),
      );
      const appointments = v.appointments.map((a) => {
        const box = planningBar(params, a.startAt, a.endAt);
        return (
          box && {
            key: a.id,
            box,
            state: "GARAGE" as BarState,
            late: null,
            text: tap(`kind.${a.kind}`),
            href: `/admin/vehicles/${v.id}?tab=calendar`,
            linked: fleet,
            label: `${name} · ${tap(`kind.${a.kind}`)} · ${knownEnd(a.endAt) ? tap("period", { start: when(a.startAt), end: when(a.endAt) }) : tap("periodOpen", { start: when(a.startAt) })}`,
          }
        );
      });
      // Must stay in (out of service, major damage, inspection overdue): from now on, no end.
      const from = now > window.from ? now : window.from;
      const holdBox =
        v.blocked && !v.bookings.some(isOut) && from < window.to
          ? planningBar(params, from, new Date(window.to.getTime() + DAY_MS))
          : null;
      const hold = holdBox && {
        key: `hold-${v.id}`,
        box: holdBox,
        state: "HOLD" as BarState,
        late: null,
        text: v.blocked!,
        href: `/admin/vehicles/${v.id}`,
        linked: fleet,
        label: `${name} · ${v.blocked}`,
      };
      const bars = [...bookings, ...appointments, hold]
        .filter((b) => b !== null && b !== undefined)
        .sort((x, y) => x.box.from - y.box.from);
      // One layout for all kinds: an appointment never hides a booking.
      const { lanes, count } = assignLanes(bars.map((b) => b.box));
      return {
        v,
        count,
        bars: bars.map((b, i) => {
          const next = bars.find((x, k) => k > i && lanes[k] === lanes[i]);
          const room = (next?.box.from ?? params.days) - b.box.to;
          return { ...b, lane: lanes[i], lateBeside: !!b.late && room >= LATE_LABEL_DAYS };
        }),
      };
    }),
  );
  const rows = laidOut.map((r, i) => ({
    ...r,
    row: 2 + laidOut.slice(0, i).reduce((sum, p) => sum + p.count, 0),
  }));
  const lastRow = 2 + laidOut.reduce((sum, p) => sum + p.count, 0);

  // --vehicle-col: narrower on phones (class on the grid), so more days show.
  const gridStyle: CSSProperties = {
    gridTemplateColumns: `minmax(var(--vehicle-col), 13rem) repeat(${params.days}, minmax(3.25rem, 1fr))`,
    // Explicit minimum: the grid itself (not only its tracks) must be as wide as the
    // columns, so the sticky vehicle column keeps sticking up to the last day.
    minWidth: `calc(var(--vehicle-col) + ${params.days} * 3.25rem)`,
  };
  const nowBox =
    now >= window.from && now < window.to ? (now.getTime() - window.from.getTime()) / DAY_MS : null;

  return (
    // Scrolls sideways inside this box only, with a scrollbar above and below; the vehicle
    // column stays in view.
    <ScrollX data-tour="planning-grid" className={PANEL} style={{ scrollPaddingLeft: "13.5rem" }}>
      <div
        className="grid text-sm [--vehicle-col:11rem] max-md:[--vehicle-col:7.5rem]"
        style={gridStyle}
      >
        <div
          className="text-muted bg-background sticky left-0 z-20 flex items-center border-r border-b px-3 py-2 text-[0.9375rem] font-medium"
          style={{ gridRow: 1, gridColumn: 1 }}
          aria-live="polite"
        >
          {t("count", { count: vehicles.length })}
        </div>
        {days.map((day, i) => (
          <div
            key={day}
            className={`border-b border-l px-1 py-2 text-center leading-tight ${
              day === today
                ? "bg-surface font-semibold"
                : isWeekend(day)
                  ? "text-muted bg-surface/60"
                  : "text-muted"
            }`}
            style={{ gridRow: 1, gridColumn: i + 2 }}
          >
            <span className="block">
              {day === today ? t("todayShort") : format.dateTime(noon(day), { weekday: "short" })}
            </span>
            <span
              className={`block text-base font-semibold tabular-nums ${day === today ? "" : "text-foreground"}`}
            >
              {format.dateTime(noon(day), { day: "numeric" })}
              <span className="sr-only">
                {" "}
                {format.dateTime(noon(day), { month: "long", year: "numeric" })}
              </span>
            </span>
          </div>
        ))}

        {nowBox !== null && (
          <div
            aria-hidden="true"
            className="pointer-events-none z-[1]"
            style={{
              gridRow: `2 / ${lastRow}`,
              gridColumn: Math.floor(nowBox) + 2,
              marginLeft: `calc(${(nowBox % 1) * 100}% - 1px)`,
            }}
          >
            <span className="bg-accent block h-full w-0.5" />
          </div>
        )}

        {rows.map(({ v, bars, row, count }) => (
          <Fragment key={v.id}>
            <div
              className="bg-background sticky left-0 z-10 flex min-h-13 flex-col justify-center border-r border-b px-3 py-1.5"
              style={{ gridRow: `${row} / span ${count}`, gridColumn: 1 }}
            >
              <span className="flex items-baseline justify-between gap-2">
                <FleetLink
                  allowed={fleet}
                  href={`/admin/vehicles/${v.id}`}
                  className={`truncate font-semibold underline-offset-2 after:absolute after:inset-0 hover:underline ${v.active ? "" : "text-muted"}`}
                >
                  {v.brand} {v.model}
                </FleetLink>
                {/* Unavailable for dates to come (meeting of 2026-12-04): the vehicle's form. */}
                {fleet && (
                  <Link
                    href={`/admin/vehicles/${v.id}?tab=calendar&block=1#block`}
                    title={t("block")}
                    aria-label={`${t("block")}, ${v.brand} ${v.model} ${v.plate}`}
                    // Phones: left out, the column stays narrow (the vehicle page has the button).
                    className="text-muted hover:text-foreground relative z-[1] -my-1 self-center rounded-[6px] p-1 max-md:hidden print:hidden"
                  >
                    <LineIcon name="lock" className="size-4" />
                  </Link>
                )}
              </span>
              <span className="text-muted font-mono text-sm">{v.plate}</span>
              {/* No bar says it: the car is out, or the days shown are over. */}
              {v.blocked && !bars.some((b) => b.state === "HOLD") && (
                <span className="text-danger text-sm font-semibold">{v.blocked}</span>
              )}
              {(() => {
                const own = discountsOf(v);
                if (own.length === 0) return null;
                return (
                  <span
                    className="text-link text-sm font-semibold"
                    title={own.map((d) => `−${d.percent} % ${d.name}`).join(" · ")}
                  >
                    {t("discountUpTo", {
                      percent: Math.max(...own.map((d) => d.percent)),
                      count: own.length,
                    })}
                  </span>
                );
              })()}
              {!v.active && <span className="text-muted text-sm">{t("inactive")}</span>}
            </div>
            {days.map((day, i) => (
              <div
                key={day}
                aria-hidden="true"
                className={`border-b border-l ${day === today ? "bg-surface" : isWeekend(day) ? "bg-surface/60" : ""}`}
                style={{ gridRow: `${row} / span ${count}`, gridColumn: i + 2 }}
              />
            ))}
            {bars.map((b) => {
              const { look, icon } = BAR[b.state];
              const style: CSSProperties = {
                gridRow: row + b.lane,
                gridColumn: `${b.box.first + 2} / span ${b.box.length}`,
                marginLeft: `calc(${b.box.before * 100}% + 1px)`,
                marginRight: `calc(${b.box.after * 100}% + 1px)`,
              };
              return (
                <Fragment key={b.key}>
                  <FleetLink
                    allowed={b.linked}
                    href={b.href}
                    title={b.label}
                    aria-label={b.label}
                    style={style}
                    className={`relative z-[2] my-1.5 flex min-h-10 min-w-0 items-center gap-1.5 self-center overflow-hidden border px-2 text-sm font-semibold whitespace-nowrap underline-offset-2 hover:underline ${look} ${
                      b.box.clippedStart ? "" : "rounded-l-lg"
                    } ${b.box.clippedEnd ? "" : "rounded-r-lg"}`}
                  >
                    <LineIcon name={icon} className="size-4.5" />
                    <span className="truncate">
                      {b.late && !b.lateBeside ? `${b.late}, ${b.text}` : !b.late && b.text}
                    </span>
                  </FleetLink>
                  {b.lateBeside && (
                    // Beside the bar, often too short to hold it. Its label already says it.
                    <span
                      aria-hidden="true"
                      className="text-danger pointer-events-none z-[2] min-w-0 self-center truncate pl-2 text-sm leading-tight font-semibold"
                      style={{
                        gridRow: row + b.lane,
                        gridColumn: `${Math.floor(b.box.to) + 2} / span ${LATE_LABEL_DAYS}`,
                        marginLeft: `calc(${((b.box.to % 1) / LATE_LABEL_DAYS) * 100}%)`,
                      }}
                    >
                      {b.late}
                      <span className="block truncate font-normal">{b.text}</span>
                    </span>
                  )}
                </Fragment>
              );
            })}
          </Fragment>
        ))}
      </div>
    </ScrollX>
  );
}
