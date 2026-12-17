import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { endOrOpen } from "@/lib/open-end";
import { Fragment, Suspense, type CSSProperties, type ReactNode } from "react";
import { Loading } from "@/components/loading";
import { ScrollX } from "@/components/scroll-x";
import { Tip } from "@/components/tip";
import { BOTTOM_DOCK } from "@/components/tab-links";
import { BUTTON_PRIMARY, DISCLOSURE, LABEL, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { agencyToday } from "@/lib/fleet-care";
import {
  addDays,
  assignLanes,
  bookingSpan,
  DEFAULT_PLANNING_SPAN,
  inPlanningView,
  isWeekend,
  parsePlanningParams,
  planningBounds,
  planningDays,
  planningQuery,
  PLANNING_SPANS,
  PLANNING_VIEWS,
  type PlanningParams,
  type PlanningView,
} from "@/lib/planning";
import { agencyDateTime, VEHICLE_CATEGORIES } from "@/lib/rental-search";
import { holdState, type VehicleHold } from "@/lib/vehicle-state";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { getPlanning } from "@/server/planning";
import { listAllDiscounts } from "@/server/discounts";

export async function generateMetadata() {
  const t = await getTranslations("Planning");
  return { title: t("title") };
}

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

type ShownStatus = "PENDING" | "CONFIRMED" | "COMPLETED";

/** Staff appointment (technical inspection, garage…): the car is not available. */
const APPOINTMENT_BAR = "bg-background text-danger border-danger";

/**
 * Bar colours by state, the codes of D42 (same as status-badge.tsx): confirmed = solid blue,
 * out with the customer = solid green, late back = solid red, pending = dashed amber outline
 * (not confirmed yet, still blocks the slot), completed = quiet grey. The bar's text and its
 * label always say the state too.
 */
const BAR: Record<ShownStatus | "OUT" | "OVERDUE", string> = {
  OVERDUE: "bg-danger text-danger-foreground border-danger",
  OUT: "bg-success text-success-foreground border-success",
  CONFIRMED: "bg-info text-info-foreground border-info",
  PENDING: "bg-background text-warning border-warning border-dashed",
  COMPLETED: "bg-surface text-muted border-line",
};

export default async function PlanningPage({
  searchParams,
}: PageProps<"/[locale]/admin/planning">) {
  const t = await getTranslations("Planning");
  return (
    <section className="space-y-4 md:space-y-6">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <Suspense fallback={<Loading />}>
        <Planning searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Planning({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/planning">["searchParams"];
}) {
  await requireAdmin("BOOKINGS");
  const query = await searchParams;
  await connection(); // "today" below is the request time
  const now = new Date();
  const params = parsePlanningParams(query, now);
  const days = planningDays(params.start, params.days);
  const { from, to } = planningBounds(params.start, params.days);
  const [{ can }, t, tap, tphase, format, allVehicles] = await Promise.all([
    getAdminAccess(),
    getTranslations("Planning"),
    getTranslations("Appointments"),
    getTranslations("BookingPhase"),
    getFormatter(),
    getPlanning({ from, to, ...params }),
  ]);
  // Discounts running in the period, when asked: shown above the grid and beside each car.
  const discounts = params.discounts
    ? (await listAllDiscounts()).filter(
        (d) => d.active && (!d.startsAt || d.startsAt < to) && (!d.endsAt || d.endsAt > from),
      )
    : [];
  const discountsOf = (v: { id: string; category: string }) =>
    discounts.filter((d) =>
      d.vehicleId ? d.vehicleId === v.id : !d.category || d.category === v.category,
    );
  const tc = await getTranslations("Cars");
  const ts = await getTranslations("Admin.vehicleState");
  const shortDay = (d: Date) => format.dateTime(d, { day: "numeric", month: "short" });
  const today = agencyToday(now);
  /** Why a car must not go out now (not back in service, inspection overdue), else null. */
  const blockedReason = (v: {
    _count: { damages: number };
    inService: boolean;
    holdReason: VehicleHold | null;
    technicalInspectionDueOn: Date | null;
  }) =>
    v._count.damages > 0
      ? t("majorDamageHint")
      : !v.inService
        ? v.holdReason && v.holdReason !== "WAITING"
          ? ts(holdState(v.holdReason))
          : t("notInService")
        : v.technicalInspectionDueOn &&
            v.technicalInspectionDueOn.toISOString().slice(0, 10) < today
          ? t("inspectionOverdue")
          : null;
  // Event types left out (old links) are dropped here; the quick view then picks the rows.
  const shown = new Set<string>(params.show);
  const candidates = allVehicles.map((v) => ({
    ...v,
    bookings: v.bookings.filter((b) => shown.has(b.status)),
    appointments: shown.has("APPOINTMENT") ? v.appointments : [],
    // "Free" lists the cars to offer: not one that must stay in.
    blocked: blockedReason(v) !== null,
  }));
  // The vehicle page needs the fleet right: plain text for the others, never a 404.
  const fleet = can("FLEET");
  const counts = Object.fromEntries(
    PLANNING_VIEWS.map((view) => [view, candidates.filter((v) => inPlanningView(view, v)).length]),
  ) as Record<PlanningView, number>;
  const vehicles = candidates.filter((v) => inPlanningView(params.view, v));
  // Midday agency time: formatted in Indian/Reunion, the date cannot shift.
  const noon = (day: string) => agencyDateTime(day, "12:00")!;
  const openEnd = (await getTranslations("Common"))("openEnd");
  const when = (d: Date | null) => formatDateTime(format, d ?? openEnd);
  const nav =
    "rounded-control border-field bg-field-background inline-flex min-h-11 items-center gap-1 border px-3 text-sm font-medium transition-colors hover:border-foreground";

  // Rows of the single grid: a header row, then each vehicle takes as many rows as it has
  // lanes (bookings handed over on the same day are stacked).
  const laidOut = vehicles.map((v) => {
    const bookingBars = v.bookings.flatMap((b) => {
      // Still out after its planned return: drawn up to today (end of the agency day), red.
      const out =
        b.status === "CONFIRMED" &&
        b.inspections.some((i) => i.kind === "PICKUP") &&
        !b.inspections.some((i) => i.kind === "RETURN");
      // No end yet (courtesy car, SAV): drawn to the edge of the window.
      const end = endOrOpen(b.endAt);
      const shownEnd = out && end < now ? agencyDateTime(addDays(today, 1), "00:00")! : end;
      const span = bookingSpan(params, b.startAt, shownEnd);
      return span ? [{ booking: b, span }] : [];
    });
    const appointmentBars = v.appointments.flatMap((a) => {
      const span = bookingSpan(params, a.startAt, a.endAt);
      return span ? [{ appointment: a, span }] : [];
    });
    // One lane layout for both kinds: an appointment never hides a booking.
    const all = [...bookingBars, ...appointmentBars].sort((x, y) => x.span.first - y.span.first);
    const { lanes, count } = assignLanes(all.map((b) => b.span));
    const laneOf = new Map(all.map((b, k) => [b, lanes[k]]));
    return {
      vehicle: v,
      bars: bookingBars,
      appointmentBars,
      lanes: bookingBars.map((b) => laneOf.get(b)!),
      appointmentLanes: appointmentBars.map((a) => laneOf.get(a)!),
      count,
    };
  });
  const rows = laidOut.map((r, i) => ({
    ...r,
    row: 2 + laidOut.slice(0, i).reduce((sum, p) => sum + p.count, 0),
  }));

  // --vehicle-col: narrower on phones (class on the grid), so more days show.
  const columns = `minmax(var(--vehicle-col), 13rem) repeat(${params.days}, minmax(2.75rem, 1fr))`;
  const gridStyle: CSSProperties = {
    gridTemplateColumns: columns,
    // Explicit minimum: the grid itself (not only its tracks) must be as wide as the
    // columns, so the sticky vehicle column keeps sticking up to the last day.
    minWidth: `calc(var(--vehicle-col) + ${params.days} * 2.75rem)`,
  };
  const dayCell = (day: string) =>
    day === today ? "bg-surface border-x-2 border-accent" : isWeekend(day) ? "bg-surface" : "";

  return (
    <div className="space-y-4">
      <Filters params={params} counts={counts} />

      {/* Phones (owner request 2026-12-11: the top of the planning took the whole screen): the
          dates and the arrows on one line, the words of the arrows for screen readers only. */}
      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <p className="text-sm font-medium sm:text-base">
          {t("range", {
            from: format.dateTime(noon(days[0]), { dateStyle: "medium" }),
            to: format.dateTime(noon(days[days.length - 1]), { dateStyle: "medium" }),
          })}
        </p>
        <nav className="flex gap-2" aria-label={t("title")}>
          <Link
            href={`/admin/planning${planningQuery(params, { start: addDays(params.start, -params.days) })}`}
            className={nav}
          >
            <span aria-hidden="true">←</span>{" "}
            <span className="max-sm:sr-only">{t("previous")}</span>
          </Link>
          <Link href={`/admin/planning${planningQuery(params, { start: null })}`} className={nav}>
            {t("today")}
          </Link>
          <Link
            href={`/admin/planning${planningQuery(params, { start: addDays(params.start, params.days) })}`}
            className={nav}
          >
            <span className="max-sm:sr-only">{t("next")}</span> <span aria-hidden="true">→</span>
          </Link>
        </nav>
      </div>

      {/* Phones: the legend folded, opened when needed; wider screens: always shown. */}
      <details className="text-sm md:hidden">
        <summary className={`${DISCLOSURE} text-sm`}>{t("legend")}</summary>
        <Legend />
      </details>
      <div className="max-md:hidden">
        <Legend />
      </div>

      {params.discounts && (
        <section
          aria-labelledby="planning-discounts"
          className="bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5"
        >
          <h2 id="planning-discounts" className={SECTION_TITLE}>
            {t("discountsTitle", { count: discounts.length })}
          </h2>
          {discounts.length === 0 ? (
            <p className="text-muted text-sm">{t("discountsNone")}</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {discounts.map((d) => (
                <li
                  key={d.id}
                  className="bg-surface rounded-control flex flex-wrap items-center gap-x-2 border px-2.5 py-1.5 text-sm"
                >
                  <span className="text-link font-semibold tabular-nums">−{d.percent} %</span>
                  <span>{d.name}</span>
                  <span className="text-muted">
                    {d.vehicle
                      ? `${d.vehicle.brand} ${d.vehicle.model}`
                      : d.category
                        ? tc(`category.${d.category}`)
                        : t("discountsFleet")}
                    {" · "}
                    {d.startsAt || d.endsAt
                      ? t("discountsDates", {
                          from: d.startsAt ? shortDay(d.startsAt) : "…",
                          to: d.endsAt ? shortDay(new Date(d.endsAt.getTime() - 1)) : "…",
                        })
                      : t("discountsAlways")}
                  </span>
                  {d.code && <span className="font-mono text-xs">{d.code}</span>}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      <p className="text-muted text-sm" aria-live="polite">
        {t("count", { count: vehicles.length })}
      </p>

      {vehicles.length === 0 ? (
        <p className="bg-background rounded-card shadow-card text-muted border p-4 sm:p-5">
          {t("empty")}
        </p>
      ) : (
        // Scrolls sideways inside this box only, with a scrollbar above and below; the vehicle
        // column stays in view.
        <ScrollX
          data-tour="planning-grid"
          className="bg-background rounded-card shadow-card border"
          style={{ scrollPaddingLeft: "13.5rem" }}
        >
          <div
            className="grid text-sm [--vehicle-col:8.5rem] max-md:[--vehicle-col:6.5rem]"
            style={gridStyle}
          >
            <div
              className={`${LABEL} text-muted bg-background sticky left-0 z-20 border-r border-b px-3 py-2`}
              style={{ gridRow: 1, gridColumn: 1 }}
            >
              {t("vehicle")}
            </div>
            {days.map((day, i) => (
              <div
                key={day}
                className={`border-b px-1 py-2 text-center text-xs leading-tight ${
                  day === today
                    ? "bg-selected text-selected-foreground font-semibold"
                    : isWeekend(day)
                      ? "bg-surface"
                      : ""
                }`}
                style={{ gridRow: 1, gridColumn: i + 2 }}
              >
                <span className="block">{format.dateTime(noon(day), { weekday: "short" })}</span>
                <span className="block tabular-nums">
                  {format.dateTime(noon(day), { day: "numeric", month: "numeric" })}
                </span>
                {day === today && <span className="sr-only">{t("todayColumn")}</span>}
              </div>
            ))}

            {rows.map(
              ({ vehicle: v, bars, lanes, appointmentBars, appointmentLanes, row: r, count }) => (
                <Fragment key={v.id}>
                  <div
                    className={`bg-background sticky left-0 z-10 border-r border-b px-3 py-2 ${
                      blockedReason(v) ? "border-l-danger border-l-4" : ""
                    }`}
                    style={{ gridRow: `${r} / span ${count}`, gridColumn: 1 }}
                  >
                    <FleetLink
                      allowed={fleet}
                      href={`/admin/vehicles/${v.id}`}
                      className={`block truncate py-0.5 underline-offset-2 hover:underline ${v.active ? "" : "text-muted"}`}
                    >
                      {v.brand} {v.model}
                    </FleetLink>
                    <span className="text-muted block font-mono text-xs">{v.plate}</span>
                    {/* Unavailable for dates to come (meeting of 2026-12-04): the vehicle's form. */}
                    {fleet && (
                      <Link
                        href={`/admin/vehicles/${v.id}?tab=calendar&block=1#block`}
                        // Phones: left out, the column stays narrow (the vehicle page has the button).
                        className="text-link block text-xs underline-offset-2 hover:underline max-md:hidden print:hidden"
                      >
                        {t("block")}
                      </Link>
                    )}
                    {params.discounts &&
                      (() => {
                        const own = discountsOf(v);
                        if (own.length === 0) return null;
                        const best = Math.max(...own.map((d) => d.percent));
                        return (
                          <span
                            className="text-link block text-xs font-semibold"
                            title={own.map((d) => `−${d.percent} % ${d.name}`).join(" · ")}
                          >
                            {t("discountUpTo", { percent: best, count: own.length })}
                          </span>
                        );
                      })()}
                    {!v.active && (
                      <span className={`${LABEL} text-muted block`}>{t("inactive")}</span>
                    )}
                    {v._count.damages === 0 && blockedReason(v) && (
                      <FleetLink
                        allowed={fleet}
                        href={`/admin/vehicles/${v.id}`}
                        className="text-danger block text-xs font-semibold underline"
                      >
                        <span aria-hidden="true">⚠ </span>
                        {blockedReason(v)}
                      </FleetLink>
                    )}
                    {v._count.damages > 0 && (
                      <FleetLink
                        allowed={fleet}
                        href={`/admin/vehicles/${v.id}`}
                        title={t("majorDamageHint")}
                        className="text-danger block text-xs font-semibold underline"
                      >
                        <span aria-hidden="true">⚠ </span>
                        {t("majorDamage", { count: v._count.damages })}
                        <span className="sr-only"> · {t("majorDamageHint")}</span>
                      </FleetLink>
                    )}
                  </div>
                  {days.map((day, i) => (
                    <div
                      key={day}
                      aria-hidden="true"
                      className={`border-b border-l ${dayCell(day)}`}
                      style={{ gridRow: `${r} / span ${count}`, gridColumn: i + 2 }}
                    />
                  ))}
                  {bars.map(({ booking: b, span }, k) => {
                    const status = b.status as ShownStatus;
                    // Handed over and not back yet: out with the customer (green, D42).
                    const isOut =
                      b.status === "CONFIRMED" &&
                      b.inspections.some((i) => i.kind === "PICKUP") &&
                      !b.inspections.some((i) => i.kind === "RETURN");
                    const overdue =
                      b.status === "CONFIRMED" &&
                      b.endAt !== null &&
                      b.endAt < now &&
                      b.inspections.some((i) => i.kind === "PICKUP") &&
                      !b.inspections.some((i) => i.kind === "RETURN");
                    // The vehicle first: off screen the row is not seen, only read.
                    const label = [
                      `${v.brand} ${v.model} (${v.plate})`,
                      t("bar", {
                        reference: b.reference,
                        customer: b.user.name,
                        status: isOut ? tphase("ongoing") : t(`status.${status}`),
                        start: when(b.startAt),
                        end: when(b.endAt),
                      }),
                      overdue && t("overdue"),
                      span.clippedStart && t("startsBefore"),
                      span.clippedEnd && t("endsAfter"),
                    ]
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <Link
                        key={b.id}
                        href={`/admin/bookings/${b.id}`}
                        title={label}
                        aria-label={label}
                        className={`relative z-0 mx-0.5 my-1 flex min-w-0 items-center gap-1 overflow-hidden border-2 px-1.5 py-0.5 text-xs whitespace-nowrap hover:underline ${BAR[overdue ? "OVERDUE" : isOut ? "OUT" : status]} ${
                          span.clippedStart ? "rounded-l-none" : "rounded-l-control"
                        } ${span.clippedEnd ? "rounded-r-none" : "rounded-r-control"}`}
                        style={{
                          gridRow: r + lanes[k],
                          gridColumn: `${span.first + 2} / span ${span.length}`,
                        }}
                      >
                        {span.clippedStart && <span aria-hidden="true">◀</span>}
                        <span className="truncate">
                          {overdue && <span className="font-semibold">{t("overdueShort")} · </span>}
                          <span className="font-mono">{b.reference}</span>
                          {span.length >= 3 && ` · ${b.user.name}`}
                        </span>
                        {span.clippedEnd && (
                          <span aria-hidden="true" className="ml-auto">
                            ▶
                          </span>
                        )}
                      </Link>
                    );
                  })}
                  {appointmentBars.map(({ appointment: a, span }, k) => {
                    const label = `${tap(`kind.${a.kind}`)} · ${tap("period", { start: when(a.startAt), end: when(a.endAt) })}`;
                    return (
                      <FleetLink
                        key={a.id}
                        allowed={fleet}
                        href={`/admin/vehicles/${v.id}?tab=calendar`}
                        title={label}
                        aria-label={label}
                        className={`relative z-0 mx-0.5 my-1 flex min-w-0 items-center overflow-hidden border-2 px-1.5 py-0.5 text-xs whitespace-nowrap hover:underline ${APPOINTMENT_BAR} ${
                          span.clippedStart ? "rounded-l-none" : "rounded-l-control"
                        } ${span.clippedEnd ? "rounded-r-none" : "rounded-r-control"}`}
                        style={{
                          gridRow: r + appointmentLanes[k],
                          gridColumn: `${span.first + 2} / span ${span.length}`,
                        }}
                      >
                        <span className="truncate">{tap(`kind.${a.kind}`)}</span>
                      </FleetLink>
                    );
                  })}
                </Fragment>
              ),
            )}
          </div>
        </ScrollX>
      )}
    </div>
  );
}

/** A link for whoever may open the vehicle page (FLEET), the same text without a link otherwise. */
function FleetLink({
  allowed,
  href,
  ...props
}: {
  allowed: boolean;
  href: string;
  className?: string;
  title?: string;
  "aria-label"?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return allowed ? <Link href={href} {...props} /> : <span {...props} />;
}

async function Legend() {
  const [t, tap, tphase] = await Promise.all([
    getTranslations("Planning"),
    getTranslations("Appointments"),
    getTranslations("BookingPhase"),
  ]);
  const swatch = "rounded-control inline-block h-3 w-6 border-2";
  return (
    <div className="space-y-1 text-xs">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className={`${LABEL} text-muted`}>{t("legend")}</span>
        {(
          [
            ["CONFIRMED", t("status.CONFIRMED")],
            ["OUT", tphase("ongoing")],
            ["OVERDUE", t("overdueShort")],
            ["PENDING", t("status.PENDING")],
            ["COMPLETED", t("status.COMPLETED")],
          ] as const
        ).map(([s, word]) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`${swatch} ${BAR[s]}`} />
            {word}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={`${swatch} ${APPOINTMENT_BAR}`} />
          {tap("legend.appointment")}
        </span>
        <span className="text-danger inline-flex items-center gap-1 font-semibold">
          <span aria-hidden="true">⚠</span>
          {t("majorDamageHint")}
        </span>
      </p>
      <p className="text-muted">{t("clippedHint")}</p>
    </div>
  );
}

/** GET form: the view lives in the URL, it can be reloaded or bookmarked. */
/**
 * One line to search (brand, model or plate, and category), then the length of the period as
 * three buttons and the quick views with their counts. The rarely used settings (event types,
 * energy, deactivated cars) still work from the URL but are no longer on screen.
 */
async function Filters({
  params,
  counts,
}: {
  params: PlanningParams;
  counts: Record<PlanningView, number>;
}) {
  const [t, tc, th] = await Promise.all([
    getTranslations("Planning"),
    getTranslations("Cars"),
    getTranslations("Hints"),
  ]);
  const chip = (active: boolean) =>
    `rounded-control inline-flex min-h-10 shrink-0 items-center gap-2 border px-3 text-sm font-medium whitespace-nowrap transition-colors sm:min-h-11 ${
      active
        ? "bg-selected text-selected-foreground border-transparent"
        : "border-field bg-field-background hover:border-foreground"
    }`;
  return (
    <div className="space-y-3">
      <form
        role="search"
        className="bg-background rounded-card shadow-card flex items-center gap-2 border p-2 sm:flex-wrap sm:gap-3 sm:p-4"
      >
        <input type="hidden" name="start" value={params.start} />
        {params.days !== DEFAULT_PLANNING_SPAN && (
          <input type="hidden" name="days" value={params.days} />
        )}
        {params.view !== "all" && <input type="hidden" name="view" value={params.view} />}
        {params.discounts && <input type="hidden" name="discounts" value="1" />}
        <label className="relative min-w-0 flex-1 sm:basis-56">
          <span className="sr-only">{t("search")}</span>
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="text-muted pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <input
            type="search"
            name="q"
            defaultValue={params.q ?? ""}
            maxLength={60}
            placeholder={t("searchPlaceholder")}
            className={`${INPUT} pl-10`}
          />
        </label>
        <label className="w-32 min-w-0 shrink-0 sm:w-auto sm:basis-52">
          <span className="sr-only">{t("category")}</span>
          <select name="category" defaultValue={params.category ?? ""} className={INPUT}>
            <option value="">{t("allCategories")}</option>
            {VEHICLE_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {tc(`category.${c}`)}
              </option>
            ))}
          </select>
        </label>
        {/* Phones: an arrow, the word for screen readers. */}
        <button type="submit" className={`${BUTTON_PRIMARY} max-sm:px-3`}>
          <span className="max-sm:sr-only">{t("apply")}</span>
          <span aria-hidden="true" className="sm:hidden">
            →
          </span>
        </button>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        {/* Quick views: what the agency looks for, with how many cars each one holds. Phones:
            one row docked at the bottom like the tabs of the other pages (owner request
            2026-12-11), scrolling sideways. */}
        <nav
          aria-label={t("viewsLabel")}
          className={`flex gap-2 overflow-x-auto md:flex-wrap ${BOTTOM_DOCK}`}
        >
          {PLANNING_VIEWS.map((v) => (
            <Link
              key={v}
              href={`/admin/planning${planningQuery(params, { view: v })}`}
              aria-current={params.view === v ? "page" : undefined}
              className={`${chip(params.view === v)} ${
                v === "pending" && counts.pending > 0 && params.view !== v ? "text-danger" : ""
              }`}
            >
              <Tip text={th(`planningView.${v}`)}>
                <span>{t(`views.${v}`)}</span>
              </Tip>
              <span className="tabular-nums">{counts[v]}</span>
            </Link>
          ))}
        </nav>
        <Link
          href={`/admin/planning${planningQuery(params, { discounts: !params.discounts })}`}
          className={`${chip(params.discounts)} ml-auto`}
        >
          {t(params.discounts ? "hideDiscounts" : "showDiscounts")}
        </Link>
        <nav aria-label={t("days")} className="flex gap-1">
          {PLANNING_SPANS.map((d) => (
            <Link
              key={d}
              href={`/admin/planning${planningQuery(params, { days: d })}`}
              aria-current={params.days === d ? "page" : undefined}
              className={chip(params.days === d)}
            >
              {t("daysShort", { count: d })}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}
