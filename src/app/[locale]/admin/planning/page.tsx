import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Fragment, Suspense, type CSSProperties } from "react";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, LABEL, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { agencyToday } from "@/lib/fleet-care";
import {
  addDays,
  assignLanes,
  bookingSpan,
  isWeekend,
  parsePlanningParams,
  planningBounds,
  planningDays,
  planningQuery,
  PLANNING_EVENTS,
  PLANNING_SPANS,
  type PlanningParams,
} from "@/lib/planning";
import { agencyDateTime, FUEL_TYPES, VEHICLE_CATEGORIES } from "@/lib/rental-search";
import { requireAdmin } from "@/server/auth";
import { getPlanning } from "@/server/planning";

export async function generateMetadata() {
  const t = await getTranslations("Planning");
  return { title: t("title") };
}

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

type ShownStatus = "PENDING" | "CONFIRMED" | "COMPLETED";

/** Bar colours by status: confirmed = solid ink, pending = dashed orange outline (not paid
 *  yet, still blocks the slot), completed = quiet grey. Text colours paired with each. */
/** Staff appointment (technical inspection, garage…): the car is not available. */
const APPOINTMENT_BAR = "bg-background text-danger border-danger";

const BAR: Record<ShownStatus, string> = {
  CONFIRMED: "bg-selected text-selected-foreground border-selected",
  PENDING: "bg-background text-foreground border-accent border-dashed",
  COMPLETED: "bg-line text-foreground border-line",
};

export default async function PlanningPage({
  searchParams,
}: PageProps<"/[locale]/admin/planning">) {
  const t = await getTranslations("Planning");
  return (
    <section className="space-y-4">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <p className="text-muted max-w-prose text-sm">{t("intro")}</p>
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
  const [t, tap, format, allVehicles] = await Promise.all([
    getTranslations("Planning"),
    getTranslations("Appointments"),
    getFormatter(),
    getPlanning({ from, to, ...params }),
  ]);
  const today = agencyToday(now);
  // Event types left out by the filter are dropped here; "busy only" then hides empty rows.
  const shown = new Set<string>(params.show);
  const vehicles = allVehicles
    .map((v) => ({
      ...v,
      bookings: v.bookings.filter((b) => shown.has(b.status)),
      appointments: shown.has("APPOINTMENT") ? v.appointments : [],
    }))
    .filter((v) => !params.busyOnly || v.bookings.length + v.appointments.length > 0);
  // Midday agency time: formatted in Indian/Reunion, the date cannot shift.
  const noon = (day: string) => agencyDateTime(day, "12:00")!;
  const when = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  const nav = "rounded-control border-field border px-3 py-1.5 text-sm hover:underline";

  // Rows of the single grid: a header row, then each vehicle takes as many rows as it has
  // lanes (bookings handed over on the same day are stacked).
  const laidOut = vehicles.map((v) => {
    const bookingBars = v.bookings.flatMap((b) => {
      const span = bookingSpan(params, b.startAt, b.endAt);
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

  const columns = `minmax(8.5rem, 13rem) repeat(${params.days}, minmax(2.75rem, 1fr))`;
  const gridStyle: CSSProperties = {
    gridTemplateColumns: columns,
    // Explicit minimum: the grid itself (not only its tracks) must be as wide as the
    // columns, so the sticky vehicle column keeps sticking up to the last day.
    minWidth: `calc(8.5rem + ${params.days} * 2.75rem)`,
  };
  const dayCell = (day: string) =>
    day === today ? "bg-surface border-x-2 border-accent" : isWeekend(day) ? "bg-surface" : "";

  return (
    <div className="space-y-4">
      <Filters params={params} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-medium">
          {t("range", {
            from: format.dateTime(noon(days[0]), { dateStyle: "medium" }),
            to: format.dateTime(noon(days[days.length - 1]), { dateStyle: "medium" }),
          })}
        </p>
        <nav className="flex flex-wrap gap-2" aria-label={t("title")}>
          <Link
            href={`/admin/planning${planningQuery(params, { start: addDays(params.start, -params.days) })}`}
            className={nav}
          >
            <span aria-hidden="true">← </span>
            {t("previous")}
          </Link>
          <Link href={`/admin/planning${planningQuery(params, { start: null })}`} className={nav}>
            {t("today")}
          </Link>
          <Link
            href={`/admin/planning${planningQuery(params, { start: addDays(params.start, params.days) })}`}
            className={nav}
          >
            {t("next")}
            <span aria-hidden="true"> →</span>
          </Link>
        </nav>
      </div>

      <Legend />

      <p className="text-muted text-sm" aria-live="polite">
        {t("count", { count: vehicles.length })}
      </p>

      {vehicles.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        // Scrolls sideways inside this box only; the vehicle column stays in view.
        <div className="rounded-card overflow-x-auto border">
          <div className="grid text-sm" style={gridStyle}>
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
                      v._count.damages > 0 ? "border-l-danger border-l-4" : ""
                    }`}
                    style={{ gridRow: `${r} / span ${count}`, gridColumn: 1 }}
                  >
                    <Link
                      href={`/admin/vehicles/${v.id}`}
                      className={`block truncate underline-offset-2 hover:underline ${v.active ? "" : "text-muted"}`}
                    >
                      {v.brand} {v.model}
                    </Link>
                    <span className="text-muted block font-mono text-xs">{v.plate}</span>
                    {!v.active && (
                      <span className={`${LABEL} text-muted block text-[0.625rem]`}>
                        {t("inactive")}
                      </span>
                    )}
                    {v._count.damages > 0 && (
                      <Link
                        href={`/admin/vehicles/${v.id}`}
                        title={t("majorDamageHint")}
                        className="text-danger block text-xs font-semibold underline"
                      >
                        <span aria-hidden="true">⚠ </span>
                        {t("majorDamage", { count: v._count.damages })}
                        <span className="sr-only"> · {t("majorDamageHint")}</span>
                      </Link>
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
                    const label = [
                      t("bar", {
                        reference: b.reference,
                        customer: b.user.name,
                        status: t(`status.${status}`),
                        start: when(b.startAt),
                        end: when(b.endAt),
                      }),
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
                        className={`relative z-0 mx-0.5 my-1 flex min-w-0 items-center gap-1 overflow-hidden border-2 px-1.5 py-0.5 text-xs whitespace-nowrap hover:underline ${BAR[status]} ${
                          span.clippedStart ? "rounded-l-none" : "rounded-l-control"
                        } ${span.clippedEnd ? "rounded-r-none" : "rounded-r-control"}`}
                        style={{
                          gridRow: r + lanes[k],
                          gridColumn: `${span.first + 2} / span ${span.length}`,
                        }}
                      >
                        {span.clippedStart && <span aria-hidden="true">◀</span>}
                        <span className="truncate">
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
                      <Link
                        key={a.id}
                        href={`/admin/vehicles/${v.id}#calendar`}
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
                      </Link>
                    );
                  })}
                </Fragment>
              ),
            )}
          </div>
        </div>
      )}
    </div>
  );
}

async function Legend() {
  const [t, tap] = await Promise.all([
    getTranslations("Planning"),
    getTranslations("Appointments"),
  ]);
  return (
    <div className="space-y-1 text-xs">
      <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className={`${LABEL} text-muted`}>{t("legend")}</span>
        {(["CONFIRMED", "PENDING", "COMPLETED"] as const).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className={`rounded-control inline-block h-3 w-6 border-2 ${BAR[s]}`}
            />
            {t(`status.${s}`)}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden="true"
            className={`rounded-control inline-block h-3 w-6 border-2 ${APPOINTMENT_BAR}`}
          />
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
async function Filters({ params }: { params: PlanningParams }) {
  const [t, tc] = await Promise.all([getTranslations("Planning"), getTranslations("Cars")]);
  const select = (
    name: string,
    label: string,
    value: string | undefined,
    options: { value: string; label: string }[],
  ) => (
    <label className="block min-w-0">
      <span className={`${LABEL} text-muted mb-1 block`}>{label}</span>
      <select name={name} defaultValue={value ?? ""} className={INPUT}>
        <option value="">{t("any")}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <form className="bg-surface rounded-card grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-[1fr_1fr_1fr_auto] lg:items-end">
      <input type="hidden" name="start" value={params.start} />
      <label className="block min-w-0 sm:col-span-2 lg:col-span-4">
        <span className={`${LABEL} text-muted mb-1 block`}>{t("search")}</span>
        <input
          type="search"
          name="q"
          defaultValue={params.q ?? ""}
          maxLength={60}
          placeholder={t("searchPlaceholder")}
          className={INPUT}
        />
      </label>
      <label className="block min-w-0">
        <span className={`${LABEL} text-muted mb-1 block`}>{t("days")}</span>
        <select name="days" defaultValue={String(params.days)} className={INPUT}>
          {PLANNING_SPANS.map((d) => (
            <option key={d} value={d}>
              {t("daysOption", { count: d })}
            </option>
          ))}
        </select>
      </label>
      {select(
        "category",
        t("category"),
        params.category,
        VEHICLE_CATEGORIES.map((c) => ({ value: c, label: tc(`category.${c}`) })),
      )}
      {select(
        "fuel",
        t("fuel"),
        params.fuel,
        FUEL_TYPES.map((f) => ({ value: f, label: tc(`fuel.${f}`) })),
      )}
      <button type="submit" className={BUTTON_PRIMARY}>
        {t("apply")}
      </button>
      <fieldset className="sm:col-span-2 lg:col-span-4">
        <legend className={`${LABEL} text-muted mb-2`}>{t("eventsTitle")}</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm">
          {PLANNING_EVENTS.map((e) => (
            <label key={e} className="flex items-center gap-2">
              <input
                type="checkbox"
                name="show"
                value={e}
                defaultChecked={params.show.includes(e)}
                className="size-4"
              />
              {t(`events.${e}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-sm sm:col-span-2 lg:col-span-4">
        <label className="flex items-center gap-2">
          <input type="checkbox" name="busyOnly" value="1" defaultChecked={params.busyOnly} />
          {t("busyOnly")}
        </label>
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            name="showInactive"
            value="1"
            defaultChecked={params.showInactive}
          />
          {t("showInactive")}
        </label>
      </div>
    </form>
  );
}
