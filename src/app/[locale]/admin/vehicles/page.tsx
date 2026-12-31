import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ResultCount } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { VehicleStateBadge } from "@/components/admin/vehicle-state-badge";
import { knownEnd } from "@/lib/open-end";
import { formatDateTime } from "@/lib/date-format";
import { agencyDayAndTime } from "@/lib/rental-search";
import {
  VEHICLE_HOLDS,
  fleetGroup,
  holdState,
  vehicleState,
  returnUrgency,
} from "@/lib/vehicle-state";
import { setVehicleHoldAction } from "./[id]/actions";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import { ConsolePageHead, PANEL, PHONE_STRIP } from "@/components/admin/console-panel";
import { Link } from "@/i18n/navigation";
import {
  matchesState,
  parseAdminVehicleFilter,
  VEHICLE_GROUP_FILTERS,
  VEHICLE_SORTS,
  VEHICLE_STATE_FILTERS,
  VEHICLE_VIEWS,
  VEHICLE_VIEW_COOKIE,
  vehicleFilterHref,
  type AdminVehicleFilter,
  type VehicleStateFilter,
} from "@/lib/admin-vehicle-filter";
import { formatCents } from "@/lib/money";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "@/lib/rental-search";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { listAllVehicles } from "@/server/vehicles";
import { listRetiredVehicles } from "@/server/vehicle-removal";
import { listMaintenance } from "@/server/agenda";
import { AlertPill, type PillTone } from "@/components/admin/alert-pill";
import { Tip } from "@/components/tip";
import { FilterChips } from "@/components/admin/filter-chips";
import { Plate } from "@/components/admin/agenda-parts";
import { LineIcon } from "@/components/line-icon";
import { nextServiceKm } from "@/lib/maintenance";
import { VehicleImage } from "@/components/vehicle-image";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { VehicleViewSwitch } from "@/components/admin/vehicle-view-switch";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("vehicles") };
}

const INPUT = "rounded-control border-field bg-field-background min-h-12 w-full border px-3 py-2";

export default async function AdminVehiclesPage({
  searchParams,
}: PageProps<"/[locale]/admin/vehicles">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-5 max-md:space-y-4">
      <ConsolePageHead
        title={t("vehicles")}
        actions={
          <>
            <Link href="/admin/vehicles/new" className={`${BUTTON_PRIMARY} max-md:hidden`}>
              <LineIcon name="plus" className="size-5" />
              {t("vehicleForm.newTitle")}
            </Link>
            {/* Phones: not orange, that "+" is the booking one of the bottom bar. */}
            <Link
              href="/admin/vehicles/new"
              aria-label={t("vehicleForm.newTitle")}
              className="rounded-control -mr-2 grid size-11 place-items-center md:hidden"
            >
              <LineIcon name="plus" />
            </Link>
          </>
        }
      />
      <Suspense fallback={<Loading />}>
        <VehicleTable searchParams={searchParams} />
      </Suspense>
      <Suspense>
        <RetiredVehicles />
      </Suspense>
    </section>
  );
}

/** An alert or the next due date in the list: opens where it is dealt with. */
const DUE_LINK = "inline-flex min-h-11 items-center underline underline-offset-2 sm:min-h-8";

/** Cars out of the fleet for good: folded away below the list, each one opens its file. */
async function RetiredVehicles() {
  await requireAdmin("FLEET");
  const [t, format, retired] = await Promise.all([
    getTranslations("Admin.vehicleRemoval"),
    getFormatter(),
    listRetiredVehicles(),
  ]);
  if (retired.length === 0) return null;
  return (
    <details className={`${PANEL} group p-4 sm:p-5`}>
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 font-semibold">
        <span
          aria-hidden="true"
          className="text-muted transition-transform group-open:rotate-90 motion-reduce:transition-none"
        >
          ›
        </span>
        {t("retiredList", { count: retired.length })}
      </summary>
      <ul className="mt-3 divide-y border-t">
        {retired.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
            <Link href={`/admin/vehicles/${v.id}`} className="text-link font-medium underline">
              {v.brand} {v.model} ({v.year})
            </Link>
            <Plate>{v.plate}</Plate>
            {v.retiredAt && (
              <span className="text-muted">
                {t("retiredOn", { date: format.dateTime(v.retiredAt, { dateStyle: "medium" }) })}
              </span>
            )}
          </li>
        ))}
      </ul>
    </details>
  );
}

async function VehicleTable({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/vehicles">["searchParams"];
}) {
  await requireAdmin("FLEET");
  const [query, jar] = await Promise.all([searchParams, cookies()]);
  const filter = parseAdminVehicleFilter(query, jar.get(VEHICLE_VIEW_COOKIE)?.value);
  await connection(); // "now" below: overdue returns and maintenance dates
  const now = new Date();
  const [{ can }, t, tc, format, vehicles, ta, maintenance] = await Promise.all([
    getAdminAccess(),
    getTranslations("Admin"),
    getTranslations("Cars"),
    getFormatter(),
    listAllVehicles(filter),
    getTranslations("Appointments.kind"),
    listMaintenance(now),
  ]);
  const alertsOf = new Map(maintenance.map((m) => [m.vehicle.id, m.alerts]));
  const mileageOf = new Map(maintenance.map((m) => [m.vehicle.id, m.currentKm]));
  const th = await getTranslations("Hints");
  const openEnd = (await getTranslations("Common"))("openEnd");
  const garageText = (a: (typeof vehicles)[number]["appointments"][number]) =>
    knownEnd(a.endAt)
      ? t("vehicleState.backOn", { kind: ta(a.kind), date: formatDateTime(format, a.endAt) })
      : t("vehicleState.backOpen", { kind: ta(a.kind) });
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeZone: "UTC" });

  /** Where each thing is dealt with (owner request 2026-12-31): the tab, or the field to update. */
  const place = (v: (typeof vehicles)[number]) => ({
    damages: `/admin/vehicles/${v.id}?tab=damages`,
    inspection: `/admin/vehicles/${v.id}/edit#gap-technicalInspection`,
    service: `/admin/vehicles/${v.id}/edit#gap-mileage`,
  });
  /** Everything that needs attention on one car, worst first. */
  const alertList = (v: (typeof vehicles)[number]) => {
    const list: { tone: PillTone; text: string; href?: string }[] = [];
    const to = place(v);
    const out = v.bookings[0];
    if (out && out.endAt && out.endAt < now)
      list.push({
        tone: "danger",
        text: t("vehicleAlerts.lateReturn"),
        href: can("BOOKINGS") ? `/admin/bookings/${out.id}` : undefined,
      });
    const major = v.damages.filter((d) => d.severity === "MAJOR").length;
    if (major > 0)
      list.push({ tone: "danger", text: t("vehicleAlerts.majorDamage"), href: to.damages });
    const other = v.damages.length - major;
    if (other > 0)
      list.push({
        tone: "soon",
        text: t("vehicleAlerts.damages", { count: other }),
        href: to.damages,
      });
    for (const a of alertsOf.get(v.id) ?? []) {
      if (a.kind === "inspection") {
        list.push(
          a.overdue
            ? { tone: "danger", text: t("vehicleAlerts.inspectionOverdue"), href: to.inspection }
            : {
                tone: "soon",
                text: t("vehicleAlerts.inspectionDue", { date: day(a.dueOn) }),
                href: to.inspection,
              },
        );
      } else if (a.kind === "service") {
        list.push(
          a.overdue
            ? { tone: "danger", text: t("vehicleAlerts.serviceOverdue"), href: to.service }
            : {
                tone: "soon",
                text: t("vehicleAlerts.serviceDue", { km: format.number(a.dueKm) }),
                href: to.service,
              },
        );
      }
    }
    // Details missing from the record: said on the vehicle file only (owner request 2026-12-31).
    return list.sort((a, b) => Number(b.tone === "danger") - Number(a.tone === "danger"));
  };
  /** The next thing planned on a car with nothing to deal with. */
  const nextDue = (v: (typeof vehicles)[number]) => {
    const km = mileageOf.get(v.id);
    const [text, href] =
      km != null
        ? [
            t("vehicleAlerts.serviceIn", { km: format.number(nextServiceKm(v) - km) }),
            place(v).service,
          ]
        : v.technicalInspectionDueOn
          ? [
              t("vehicleAlerts.inspectionOn", {
                date: day(v.technicalInspectionDueOn.toISOString()),
              }),
              place(v).inspection,
            ]
          : [t("vehicleAlerts.ok"), null];
    return href ? (
      <Link href={href} className={DUE_LINK}>
        {text}
      </Link>
    ) : (
      text
    );
  };
  /** What needs attention, in words, each with its explanation; else what comes next. */
  const due = (v: (typeof vehicles)[number], list: ReturnType<typeof alertList>) => (
    <span key="alerts" className="flex flex-col items-start gap-1">
      {list.length === 0
        ? nextDue(v)
        : list.map((p) => (
            <Tip
              key={p.text}
              text={th(p.tone === "danger" ? "alertDanger" : "alertSoon")}
              focusable={!p.href}
              align="start"
            >
              {p.href ? (
                <Link
                  href={p.href}
                  className={`${DUE_LINK} font-semibold ${p.tone === "danger" ? "text-danger" : "text-warning"}`}
                >
                  {p.text}
                </Link>
              ) : (
                <span
                  className={`font-semibold ${p.tone === "danger" ? "text-danger" : "text-warning"}`}
                >
                  {p.text}
                </span>
              )}
            </Tip>
          ))}
    </span>
  );
  const odometer = (v: (typeof vehicles)[number]) => {
    const km = mileageOf.get(v.id);
    return km == null ? "—" : t("vehicleAlerts.km", { km: format.number(km) });
  };
  // Cars with a blocking problem first, then those to plan, then the rest (brand order kept).
  const rank = (alerts: ReturnType<typeof alertList>) =>
    alerts.some((a) => a.tone === "danger") ? 0 : alerts.length > 0 ? 1 : 2;
  /** What the car is doing now, and why it cannot go out when it cannot. */
  const situation = (v: (typeof vehicles)[number]) => {
    const out = v.bookings[0];
    const garage = v.appointments[0];
    // Must not go out: major damage open or technical inspection overdue.
    const blocker = v.damages.some((d) => d.severity === "MAJOR")
      ? ("majorDamage" as const)
      : (alertsOf.get(v.id) ?? []).some((x) => x.kind === "inspection" && x.overdue)
        ? ("inspectionOverdue" as const)
        : null;
    const state = vehicleState({
      active: v.active,
      hold: v.holdReason,
      out: !!out,
      appointment: garage?.kind,
      blocker,
    });
    // The colour of the expected return follows how pressing it is (owner request 2026-12-31).
    const urgency = returnUrgency(out?.endAt ?? null, now);
    const detailTone: "muted" | "warning" | "danger" =
      !out || urgency === "later" ? "muted" : urgency === "late" ? "danger" : "warning";
    const detail = out
      ? t(`vehicleState.return.${urgency}`, {
          date: formatDateTime(format, out.endAt ?? openEnd),
          time: out.endAt ? agencyDayAndTime(out.endAt).time : "",
        })
      : garage
        ? garageText(garage)
        : blocker
          ? t(`vehicleAlerts.${blocker}`)
          : v.outOfServiceSince
            ? t("vehicleState.since", { date: formatDateTime(format, v.outOfServiceSince) })
            : undefined;
    // The expected return opens the rental, for staff who may open bookings.
    const detailHref = out && can("BOOKINGS") ? `/admin/bookings/${out.id}` : undefined;
    // The dashboard tile counting it: the tiles only count cars shown on the site.
    const group = v.active
      ? fleetGroup({
          rented: !!out,
          atGarage: !!garage,
          inService: v.inService,
          blocked: !!blocker,
        })
      : null;
    return { state, detail, detailHref, detailTone, group };
  };
  // The state badge opens the state dialog, as on the vehicle page (owner request 2026-12-24).
  const holdChoices = (["IN_SERVICE", ...VEHICLE_HOLDS] as const).map((value) => {
    const s = value === "IN_SERVICE" ? "available" : holdState(value);
    return { value, state: s, label: t(`vehicleState.${s}`), hint: th(`vehicleState.${s}`) };
  });
  const change = (v: (typeof vehicles)[number]) => ({
    current: v.holdReason ?? "IN_SERVICE",
    visible: v.active,
    running: v.appointments[0] && {
      id: v.appointments[0].id,
      text: garageText(v.appointments[0]),
    },
    rented:
      v.bookings[0] &&
      t("vehicleHold.rented", {
        reference: v.bookings[0].reference,
        date: formatDateTime(format, v.bookings[0].endAt ?? openEnd),
      }),
    action: setVehicleHoldAction.bind(null, v.id),
    choices: holdChoices,
  });
  const all = vehicles.map((v) => ({ v, alerts: alertList(v), ...situation(v) }));
  const match = (k: VehicleStateFilter, r: (typeof all)[number]) =>
    matchesState(k, { state: r.state, alerts: r.alerts.length, group: r.group });
  // A dashboard tile's group shows as a quick filter while it is the one selected.
  const quickFilters: VehicleStateFilter[] = (VEHICLE_GROUP_FILTERS as readonly string[]).includes(
    filter.state,
  )
    ? [...VEHICLE_STATE_FILTERS, filter.state]
    : [...VEHICLE_STATE_FILTERS];
  const counts = Object.fromEntries(
    quickFilters.map((k) => [k, all.filter((r) => match(k, r)).length]),
  ) as Record<VehicleStateFilter, number>;
  // Brand and model, then plate: the agency tells two alike cars apart by their plate.
  const byName = (a: (typeof all)[number], b: (typeof all)[number]) =>
    a.v.brand.localeCompare(b.v.brand, undefined, { sensitivity: "base" }) ||
    a.v.model.localeCompare(b.v.model, undefined, { numeric: true, sensitivity: "base" }) ||
    a.v.plate.localeCompare(b.v.plate, undefined, { numeric: true, sensitivity: "base" });
  const rows = all
    .filter((r) => match(filter.state, r))
    .sort((a, b) =>
      filter.sort === "priceAsc"
        ? a.v.dailyRateCents - b.v.dailyRateCents
        : filter.sort === "priceDesc"
          ? b.v.dailyRateCents - a.v.dailyRateCents
          : filter.sort === "brand"
            ? byName(a, b)
            : rank(a.alerts) - rank(b.alerts) || byName(a, b),
    );
  const blocking = rows.filter((r) => rank(r.alerts) === 0).length;
  const toPlan = rows.filter((r) => rank(r.alerts) === 1).length;

  return (
    <div className="space-y-4">
      <Search filter={filter} />
      {/* Quick filters by what the car is doing: one click, the count on each. */}
      <FilterChips
        label={t("vehicleSearch.quick")}
        // An empty group is left out, unless it is the one shown.
        chips={quickFilters
          .filter((k) => k === "all" || k === filter.state || counts[k] > 0)
          .map((k) => ({
            key: k,
            label: t(`vehicleSearch.states.${k}`),
            href: vehicleFilterHref(filter, { state: k }),
            count: counts[k],
            active: filter.state === k,
            alert: k === "watch" && counts.watch > 0,
            hint: th(`filter.${k}`),
          }))}
      />
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ResultCount count={rows.length} />
        {/* Phones: the compact list only, no choice of view. */}
        <div className="max-sm:hidden">
          <VehicleViewSwitch
            label={t("vehicleSearch.view")}
            current={filter.view}
            views={VEHICLE_VIEWS.map((view) => ({
              view,
              name: t(`vehicleSearch.views.${view}`),
              href: vehicleFilterHref(filter, { view }),
            }))}
          />
        </div>
        {blocking > 0 && (
          <AlertPill tone="danger" hint={th("summaryBlocking")}>
            {t("vehicleAlerts.summaryBlocking", { count: blocking })}
          </AlertPill>
        )}
        {toPlan > 0 && (
          <AlertPill tone="soon" hint={th("summaryToPlan")}>
            {t("vehicleAlerts.summaryToPlan", { count: toPlan })}
          </AlertPill>
        )}
      </div>
      {rows.length === 0 ? (
        <p className={`${PANEL} text-muted p-6 text-center`}>{t("vehicleFilters.empty")}</p>
      ) : filter.view === "grid" ? (
        // Cards with the photo: the agency recognises a car by its look.
        <ul
          data-tour="vehicle-list"
          className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4"
        >
          {rows.map(({ v, alerts, state, detail, detailHref, detailTone }) => (
            <li key={v.id} className={`${PANEL} relative flex flex-col overflow-hidden`}>
              <VehicleImage
                src={v.imageUrl}
                sizes="(min-width: 1536px) 20rem, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 100vw"
                kind={v.category}
              />
              <div className="flex flex-1 flex-col gap-2 p-4">
                <div className="flex items-start justify-between gap-2">
                  {/* The whole card opens the vehicle (stretched link); badges stay above it. */}
                  <Link
                    href={`/admin/vehicles/${v.id}`}
                    className="text-lg leading-tight font-semibold after:absolute after:inset-0 hover:underline"
                  >
                    {v.brand} {v.model} <span className="text-muted font-normal">({v.year})</span>
                  </Link>
                  <Plate>{v.plate}</Plate>
                </div>
                <p className="text-muted text-sm">
                  {`${tc(`category.${v.category}`)} · ${tc(`fuel.${v.fuel}`)} · ${tc(`transmission.${v.transmission}`)}`}
                </p>
                <div className="relative z-10 mt-auto flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold tabular-nums">
                    {formatCents(format, v.dailyRateCents)}
                  </span>
                  <VehicleStateBadge
                    state={state}
                    label={t(`vehicleState.${state}`)}
                    detail={detail}
                    detailHref={detailHref}
                    detailTone={detailTone}
                    change={change(v)}
                  />
                </div>
                <div className="relative z-10 text-sm">{due(v, alerts)}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div data-tour="vehicle-list">
          {/* Phone: a card per car, the plate large: it is what tells two alike cars apart. */}
          <ul className="space-y-3 sm:hidden">
            {rows.map(({ v, alerts, state, detail, detailHref, detailTone }) => (
              <li key={v.id} className={`${PANEL} relative space-y-2.5 p-3.5`}>
                <div className="flex items-center gap-3">
                  <div className="w-22 shrink-0">
                    <VehicleImage src={v.imageUrl} sizes="5.5rem" kind={v.category} />
                  </div>
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <Link
                      href={`/admin/vehicles/${v.id}`}
                      className="block text-[1.0625rem] leading-tight font-semibold after:absolute after:inset-0"
                    >
                      {v.brand} {v.model}
                    </Link>
                    <Plate large>{v.plate}</Plate>
                  </div>
                  <LineIcon name="chevronRight" className="text-muted size-5" />
                </div>
                <div className="relative z-10 w-fit max-w-full">
                  <VehicleStateBadge
                    state={state}
                    label={t(`vehicleState.${state}`)}
                    detail={detail}
                    detailHref={detailHref}
                    detailTone={detailTone}
                    change={change(v)}
                  />
                </div>
                <div className="flex items-end justify-between gap-3 border-t pt-2.5 text-[0.9375rem]">
                  <div className="relative z-10 min-w-0">{due(v, alerts)}</div>
                  <span className="text-muted whitespace-nowrap tabular-nums">
                    {t("vehicleAlerts.perDay", { price: formatCents(format, v.dailyRateCents) })}
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className={`${PANEL} overflow-hidden px-4 py-2 max-sm:hidden`}>
            <DataTable
              rowLink
              label={t("vehicles")}
              headers={[
                t("columns.vehicle"),
                t("columns.plate"),
                t("vehicleState.column"),
                t("vehicleAlerts.dueColumn"),
                { label: t("vehicleAlerts.odometer"), numeric: true, hideBelow: "md" },
                { label: t("columns.dailyRate"), numeric: true },
              ]}
              rows={rows.map(({ v, alerts, state, detail, detailHref, detailTone }) => [
                <span key="file" className="flex min-w-52 items-center gap-3">
                  <span className="w-20 shrink-0">
                    <VehicleImage src={v.imageUrl} sizes="5rem" kind={v.category} />
                  </span>
                  <span>
                    <Link
                      href={`/admin/vehicles/${v.id}`}
                      className="text-base font-semibold hover:underline"
                    >
                      {v.brand} {v.model} <span className="text-muted font-normal">({v.year})</span>
                    </Link>
                    <span className="text-muted block">
                      {`${tc(`category.${v.category}`)}, ${tc(`fuel.${v.fuel}`)}, ${tc(`transmission.${v.transmission}`)}`}
                    </span>
                  </span>
                </span>,
                <Plate key="plate">{v.plate}</Plate>,
                <VehicleStateBadge
                  key="state"
                  state={state}
                  label={t(`vehicleState.${state}`)}
                  detail={detail}
                  detailHref={detailHref}
                  detailTone={detailTone}
                  change={change(v)}
                />,
                due(v, alerts),
                odometer(v),
                formatCents(format, v.dailyRateCents),
              ])}
            />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * One line to search: text (brand, model, plate), then category, energy, gearbox and order.
 * A GET form: the search lives in the URL. The quick state filter is kept as a hidden field.
 */
async function Search({ filter }: { filter: AdminVehicleFilter }) {
  const [t, tc] = await Promise.all([getTranslations("Admin"), getTranslations("Cars")]);
  const select = (
    name: "category" | "fuel" | "transmission",
    label: string,
    options: { value: string; label: string }[],
  ) => (
    <label className="min-w-0">
      <span className="sr-only">{label}</span>
      <select name={name} defaultValue={filter[name] ?? ""} className={INPUT}>
        <option value="">{label}</option>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </label>
  );
  const searched = Boolean(filter.q || filter.category || filter.fuel || filter.transmission);
  const picked = [filter.category, filter.fuel, filter.transmission].filter(Boolean).length;
  return (
    <form role="search" className={`${PHONE_STRIP} max-md:-mt-4 max-md:py-3`}>
      {filter.state !== "all" && <input type="hidden" name="state" value={filter.state} />}
      {filter.view !== "details" && <input type="hidden" name="view" value={filter.view} />}
      {/* The lists fold behind "Filters" (no name: never sent with the form). */}
      <input
        id="vehicle-more-filters"
        type="checkbox"
        defaultChecked={picked > 0 || filter.sort !== VEHICLE_SORTS[0]}
        className="peer sr-only"
      />
      <div className="peer-checked:[&_label:last-of-type]:bg-selected peer-checked:[&_label:last-of-type]:text-selected-foreground peer-focus-visible:[&_label:last-of-type]:outline-accent flex max-w-2xl gap-2 peer-focus-visible:[&_label:last-of-type]:outline-2 peer-focus-visible:[&_label:last-of-type]:outline-offset-2">
        <label className="relative min-w-0 flex-1">
          <span className="sr-only">{t("filters.search")}</span>
          <LineIcon
            name="search"
            className="text-muted pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2"
          />
          <input
            type="search"
            name="q"
            defaultValue={filter.q}
            placeholder={t("vehicleFilters.searchPlaceholder")}
            className={`${INPUT} pl-11`}
          />
        </label>
        <button type="submit" className={`${BUTTON_SECONDARY} shrink-0 px-4`}>
          <span className="max-sm:sr-only">{t("vehicleSearch.submit")}</span>
          <LineIcon name="arrowRight" className="size-5 sm:hidden" />
        </button>
        <label
          htmlFor="vehicle-more-filters"
          className="rounded-control border-field bg-field-background inline-flex min-h-12 shrink-0 cursor-pointer items-center gap-2 border px-4 text-[0.9375rem] font-medium"
        >
          <LineIcon name="sliders" className="size-5" />
          <span className="max-sm:sr-only">{t("vehicleSearch.moreFilters")}</span>
          {picked > 0 && <span className="font-semibold tabular-nums">{picked}</span>}
        </label>
      </div>
      <div className="hidden gap-3 pt-3 peer-checked:grid sm:grid-cols-2 lg:grid-cols-4">
        {select(
          "category",
          t("vehicleSearch.anyCategory"),
          VEHICLE_CATEGORIES.map((c) => ({ value: c, label: tc(`category.${c}`) })),
        )}
        {select(
          "fuel",
          t("vehicleSearch.anyFuel"),
          FUEL_TYPES.map((f) => ({ value: f, label: tc(`fuel.${f}`) })),
        )}
        {select(
          "transmission",
          t("vehicleSearch.anyTransmission"),
          TRANSMISSIONS.map((g) => ({ value: g, label: tc(`transmission.${g}`) })),
        )}
        <label className="min-w-0">
          <span className="sr-only">{t("vehicleSearch.sort")}</span>
          <select name="sort" defaultValue={filter.sort} className={INPUT}>
            {VEHICLE_SORTS.map((s) => (
              <option key={s} value={s}>
                {t(`vehicleSearch.sorts.${s}`)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {searched && (
        <Link
          href={vehicleFilterHref({ state: filter.state, sort: filter.sort, view: filter.view })}
          className="text-link mt-1 inline-flex min-h-11 items-center text-[0.9375rem] underline"
        >
          {t("filters.reset")}
        </Link>
      )}
    </form>
  );
}
