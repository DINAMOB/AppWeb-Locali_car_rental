import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ConsolePageHead, PHONE_STRIP } from "@/components/admin/console-panel";
import { FilterChips } from "@/components/admin/filter-chips";
import { LineIcon } from "@/components/line-icon";
import { Loading } from "@/components/loading";
import { SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { agencyToday } from "@/lib/fleet-care";
import {
  addDays,
  DEFAULT_PLANNING_SPAN,
  inPlanningView,
  parsePlanningParams,
  planningBounds,
  planningDays,
  planningQuery,
  PLANNING_SPANS,
  PLANNING_VIEWS,
  type PlanningParams,
} from "@/lib/planning";
import { agencyDateTime, VEHICLE_CATEGORIES } from "@/lib/rental-search";
import { holdState, type VehicleHold } from "@/lib/vehicle-state";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { listAllDiscounts } from "@/server/discounts";
import { getPlanning } from "@/server/planning";
import { Legend } from "./_parts/bar";
import { PlanningDay } from "./_parts/day";
import { PlanningGrid } from "./_parts/grid";
import { isOut, type PlanningRow } from "./_parts/rows";

export async function generateMetadata() {
  const t = await getTranslations("Planning");
  return { title: t("title") };
}

const CONTROL =
  "rounded-control inline-flex min-h-11 items-center justify-center border px-3.5 text-[0.9375rem] font-medium whitespace-nowrap transition-colors";
const control = (active = false) =>
  `${CONTROL} ${
    active
      ? "bg-selected text-selected-foreground border-transparent"
      : "border-field bg-field-background hover:border-foreground"
  }`;

export default function PlanningPage({ searchParams }: PageProps<"/[locale]/admin/planning">) {
  return (
    <Suspense fallback={<Loading />}>
      <Planning searchParams={searchParams} />
    </Suspense>
  );
}

/**
 * Who has which car, and when. From md: the grid, a car a row. Phones: one day at a time
 * (PlanningDay), or the same grid with "By car".
 */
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
  const [{ can }, t, ts, tc, th, format, allVehicles] = await Promise.all([
    getAdminAccess(),
    getTranslations("Planning"),
    getTranslations("Admin.vehicleState"),
    getTranslations("Cars"),
    getTranslations("Hints"),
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
  const candidates: PlanningRow[] = allVehicles.map((v) => ({
    ...v,
    bookings: v.bookings.filter((b) => shown.has(b.status)),
    appointments: shown.has("APPOINTMENT") ? v.appointments : [],
    blocked: blockedReason(v),
  }));
  // "Free" lists the cars to offer: not one that must stay in.
  const inView = (view: (typeof PLANNING_VIEWS)[number]) =>
    candidates.filter((v) => inPlanningView(view, { ...v, blocked: v.blocked !== null }));
  // Cars late first, then the fleet in its usual order.
  const late = (v: PlanningRow) => v.bookings.some((b) => isOut(b) && b.endAt && b.endAt < now);
  const vehicles = inView(params.view).sort((a, b) => Number(late(b)) - Number(late(a)));
  // The vehicle page needs the fleet right: plain text for the others, never a 404.
  const fleet = can("FLEET");
  // Midday agency time: formatted in Indian/Reunion, the date cannot shift.
  const noon = (day: string) => agencyDateTime(day, "12:00")!;
  const longDay = (day: string) =>
    format.dateTime(noon(day), { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const here = (override: Parameters<typeof planningQuery>[1]) =>
    `/admin/planning${planningQuery(params, override)}`;
  const byDay = params.by === "day";
  /** What the grid needs: on a phone, only with "By car". */
  const gridOnly = byDay ? "max-md:hidden" : "";

  return (
    <section className="md:space-y-5">
      <ConsolePageHead
        title={t("title")}
        actions={
          <>
            <nav aria-label={t("by.label")} className="flex gap-1.5 md:hidden">
              {(["day", "car"] as const).map((by) => (
                <Link
                  key={by}
                  href={here({ by, day: params.day })}
                  aria-current={params.by === by ? "page" : undefined}
                  className={control(params.by === by)}
                >
                  {t(`by.${by}`)}
                </Link>
              ))}
            </nav>
            <Moves params={params} here={here} className="max-md:hidden" />
          </>
        }
      >
        <p className="text-muted text-[0.9375rem] max-md:hidden">
          {t("range", { from: longDay(days[0]), to: longDay(days[days.length - 1]) })}
        </p>
      </ConsolePageHead>

      {byDay && (
        <nav
          aria-label={t("chooseDay")}
          className={`${PHONE_STRIP} [scrollbar-width:none] overflow-x-auto md:hidden`}
        >
          <ul className="flex w-max gap-2 py-3">
            <li>
              <Link
                href={here({ start: addDays(params.start, -params.days) })}
                aria-label={t("previous")}
                className={`${control()} h-full px-2.5`}
              >
                <LineIcon name="arrowLeft" className="size-5" />
              </Link>
            </li>
            {days.map((day) => (
              <li key={day}>
                <Link
                  href={here({ day })}
                  aria-current={day === params.day ? "date" : undefined}
                  className={`${control(day === params.day)} min-h-14 min-w-14 flex-col px-1 leading-tight`}
                >
                  <span className="text-sm">
                    {day === today
                      ? t("todayShort")
                      : format.dateTime(noon(day), { weekday: "short" })}
                  </span>
                  <span className="text-lg font-semibold tabular-nums">
                    {format.dateTime(noon(day), { day: "numeric" })}
                  </span>
                </Link>
              </li>
            ))}
            <li>
              <Link
                href={here({ start: addDays(params.start, params.days) })}
                aria-label={t("next")}
                className={`${control()} h-full px-2.5`}
              >
                <LineIcon name="arrowRight" className="size-5" />
              </Link>
            </li>
          </ul>
        </nav>
      )}

      <div className="space-y-4 max-md:pt-4">
        <div className={`flex flex-wrap items-center justify-between gap-3 ${gridOnly}`}>
          <FilterChips
            label={t("viewsLabel")}
            chips={PLANNING_VIEWS.map((view) => ({
              key: view,
              label: t(`views.${view}`),
              href: here({ view }),
              count: inView(view).length,
              active: params.view === view,
              hint: th(`planningView.${view}`),
            }))}
          />
          <Search params={params} />
        </div>
        <Moves
          params={params}
          here={here}
          className={byDay ? "hidden" : "[scrollbar-width:none] overflow-x-auto md:hidden"}
        />
        <div className={`flex flex-wrap items-center justify-between gap-3 ${gridOnly}`}>
          <Legend />
          <Link
            href={here({ discounts: !params.discounts })}
            className="text-link inline-flex min-h-11 items-center text-[0.9375rem] font-medium underline underline-offset-4"
          >
            {t(params.discounts ? "hideDiscounts" : "showDiscounts")}
          </Link>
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
                    {d.code && <span className="font-mono text-sm">{d.code}</span>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {byDay && (
          <div className="md:hidden">
            <PlanningDay params={params} rows={candidates} now={now} fleet={fleet} />
          </div>
        )}
        <div className={gridOnly}>
          {vehicles.length === 0 ? (
            <p className="bg-background rounded-card shadow-card text-muted border p-4 sm:p-5">
              {t("empty")}
            </p>
          ) : (
            <PlanningGrid
              params={params}
              rows={vehicles}
              now={now}
              fleet={fleet}
              discountsOf={discountsOf}
            />
          )}
        </div>
      </div>
    </section>
  );
}

/** Earlier, today, later, then how many days. */
async function Moves({
  params,
  here,
  className,
}: {
  params: PlanningParams;
  here: (override: Parameters<typeof planningQuery>[1]) => string;
  className: string;
}) {
  const t = await getTranslations("Planning");
  return (
    <div className={className}>
      <div className="flex w-max gap-4">
        <nav className="flex gap-2" aria-label={t("title")}>
          <Link
            href={here({ start: addDays(params.start, -params.days) })}
            aria-label={t("previous")}
            title={t("previous")}
            className={control()}
          >
            <LineIcon name="arrowLeft" className="size-5" />
          </Link>
          <Link href={here({ start: null })} className={control()}>
            {t("today")}
          </Link>
          <Link
            href={here({ start: addDays(params.start, params.days) })}
            aria-label={t("next")}
            title={t("next")}
            className={control()}
          >
            <LineIcon name="arrowRight" className="size-5" />
          </Link>
        </nav>
        <nav aria-label={t("days")} className="flex gap-2">
          {PLANNING_SPANS.map((d) => (
            <Link
              key={d}
              href={here({ days: d })}
              aria-current={params.days === d ? "page" : undefined}
              className={control(params.days === d)}
            >
              {t("daysOption", { count: d })}
            </Link>
          ))}
        </nav>
      </div>
    </div>
  );
}

/**
 * Brand, model or plate, and the category. A GET form: the view lives in the URL, it can be
 * reloaded or bookmarked. The rarely used settings (event types, energy, deactivated cars) still
 * work from the URL but are no longer on screen.
 */
async function Search({ params }: { params: PlanningParams }) {
  const [t, tc] = await Promise.all([getTranslations("Planning"), getTranslations("Cars")]);
  const field = "rounded-control border-field bg-field-background min-h-11 border text-[0.9375rem]";
  return (
    <form role="search" className="flex items-center gap-2 max-md:w-full">
      <input type="hidden" name="start" value={params.start} />
      {params.days !== DEFAULT_PLANNING_SPAN && (
        <input type="hidden" name="days" value={params.days} />
      )}
      {params.view !== "all" && <input type="hidden" name="view" value={params.view} />}
      {params.discounts && <input type="hidden" name="discounts" value="1" />}
      {params.by === "car" && <input type="hidden" name="by" value="car" />}
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">{t("search")}</span>
        <LineIcon
          name="search"
          className="text-muted pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2"
        />
        <input
          type="search"
          name="q"
          defaultValue={params.q ?? ""}
          maxLength={60}
          placeholder={t("searchPlaceholder")}
          className={`${field} w-full pr-2 pl-10 md:w-52`}
        />
      </label>
      <label className="shrink-0">
        <span className="sr-only">{t("category")}</span>
        <select
          name="category"
          defaultValue={params.category ?? ""}
          className={`${field} px-2 max-sm:w-28`}
        >
          <option value="">{t("allCategories")}</option>
          {VEHICLE_CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {tc(`category.${c}`)}
            </option>
          ))}
        </select>
      </label>
      <button type="submit" aria-label={t("apply")} title={t("apply")} className={control()}>
        <LineIcon name="arrowRight" className="size-5" />
      </button>
    </form>
  );
}
