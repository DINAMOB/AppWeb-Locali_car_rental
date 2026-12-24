import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ResultCount } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { VehicleStateBadge } from "@/components/admin/vehicle-state-badge";
import { formatDateTime } from "@/lib/date-format";
import { VEHICLE_HOLDS, fleetGroup, holdState, vehicleState } from "@/lib/vehicle-state";
import { setVehicleHoldAction } from "./[id]/actions";
import { BUTTON_PRIMARY } from "@/components/ui";
import { ConsolePageHead, FILTER_BAR, PANEL } from "@/components/admin/console-panel";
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
import { requireAdmin } from "@/server/auth";
import { listAllVehicles } from "@/server/vehicles";
import { listRetiredVehicles } from "@/server/vehicle-removal";
import { listMaintenance } from "@/server/agenda";
import { AlertPill, type PillTone } from "@/components/admin/alert-pill";
import { Tip } from "@/components/tip";
import { BOTTOM_DOCK } from "@/components/tab-links";
import { VehicleImage } from "@/components/vehicle-image";
import { connection } from "next/server";
import { cookies } from "next/headers";
import { VehicleViewSwitch } from "@/components/admin/vehicle-view-switch";
import { vehicleGaps } from "@/lib/missing-info";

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
    <section className="space-y-5">
      <ConsolePageHead
        title={t("vehicles")}
        actions={
          <Link
            href="/admin/vehicles/new"
            className={`${BUTTON_PRIMARY} max-sm:min-h-10 max-sm:px-3 max-sm:text-xs`}
          >
            <svg
              aria-hidden="true"
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
            {t("vehicleForm.newTitle")}
          </Link>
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
            <span className="bg-surface rounded-control px-2 py-0.5 font-mono text-xs">
              {v.plate}
            </span>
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
  const [t, tc, format, vehicles, ta, maintenance] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Cars"),
    getFormatter(),
    listAllVehicles(filter),
    getTranslations("Appointments.kind"),
    listMaintenance(now),
  ]);
  const alertsOf = new Map(maintenance.map((m) => [m.vehicle.id, m.alerts]));
  const th = await getTranslations("Hints");
  const openEnd = (await getTranslations("Common"))("openEnd");
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeZone: "UTC" });

  /** Everything that needs attention on one car, worst first. */
  const alertList = (v: (typeof vehicles)[number]) => {
    const list: { tone: PillTone; text: string; hint?: string }[] = [];
    const out = v.bookings[0];
    if (out && out.endAt && out.endAt < now)
      list.push({ tone: "danger", text: t("vehicleAlerts.lateReturn") });
    const major = v.damages.filter((d) => d.severity === "MAJOR").length;
    if (major > 0) list.push({ tone: "danger", text: t("vehicleAlerts.majorDamage") });
    const other = v.damages.length - major;
    if (other > 0) list.push({ tone: "soon", text: t("vehicleAlerts.damages", { count: other }) });
    for (const a of alertsOf.get(v.id) ?? []) {
      if (a.kind === "inspection") {
        list.push(
          a.overdue
            ? { tone: "danger", text: t("vehicleAlerts.inspectionOverdue") }
            : { tone: "soon", text: t("vehicleAlerts.inspectionDue", { date: day(a.dueOn) }) },
        );
      } else if (a.kind === "service") {
        list.push(
          a.overdue
            ? { tone: "danger", text: t("vehicleAlerts.serviceOverdue") }
            : { tone: "soon", text: t("vehicleAlerts.serviceDue", { km: format.number(a.dueKm) }) },
        );
      }
    }
    // Details missing from the record (photo, inspection date…): to complete, never blocking.
    const gaps = vehicleGaps(v);
    if (gaps.length > 0) {
      list.push({
        tone: "soon",
        text: t("missingInfo.label", {
          items: format.list(gaps.map((g) => t(`missingInfo.vehicle.${g}`))),
        }),
        hint: t("missingInfo.hint"),
      });
    }
    return list.sort((a, b) => Number(b.tone === "danger") - Number(a.tone === "danger"));
  };
  const pills = (list: ReturnType<typeof alertList>) => {
    return (
      <span key="alerts" className="flex max-w-80 flex-wrap gap-1.5">
        {list.length === 0 ? (
          <AlertPill tone="ok" hint={th("alertOk")}>
            {t("vehicleAlerts.ok")}
          </AlertPill>
        ) : (
          list.map((p) => (
            <AlertPill
              key={p.text}
              tone={p.tone}
              hint={p.hint ?? th(p.tone === "danger" ? "alertDanger" : "alertSoon")}
            >
              {p.text}
            </AlertPill>
          ))
        )}
      </span>
    );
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
    const detail = out
      ? t("vehicleState.returnOn", { date: formatDateTime(format, out.endAt ?? openEnd) })
      : garage
        ? t("vehicleState.backOn", {
            kind: ta(garage.kind),
            date: formatDateTime(format, garage.endAt),
          })
        : blocker
          ? t(`vehicleAlerts.${blocker}`)
          : v.outOfServiceSince
            ? t("vehicleState.since", { date: formatDateTime(format, v.outOfServiceSince) })
            : undefined;
    // The dashboard tile counting it: the tiles only count cars shown on the site.
    const group = v.active
      ? fleetGroup({
          rented: !!out,
          atGarage: !!garage,
          inService: v.inService,
          blocked: !!blocker,
        })
      : null;
    return { state, detail, group };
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
      text: t("vehicleState.backOn", {
        kind: ta(v.appointments[0].kind),
        date: formatDateTime(format, v.appointments[0].endAt),
      }),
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
      <nav
        aria-label={t("vehicleSearch.quick")}
        // Phones: docked at the bottom like the tabs of the other pages (owner request 2026-12-11).
        className={`-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0 ${BOTTOM_DOCK}`}
      >
        <div className="bg-background md:shadow-card md:rounded-card inline-flex min-w-max gap-1 md:border md:p-1">
          {quickFilters.map((k) => {
            const active = filter.state === k;
            return (
              <Link
                key={k}
                href={vehicleFilterHref(filter, { state: k })}
                aria-current={active ? "page" : undefined}
                className={`rounded-control inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium transition-colors ${
                  active
                    ? "bg-selected text-selected-foreground font-semibold max-md:border max-md:border-transparent"
                    : "text-muted hover:bg-surface hover:text-foreground max-md:border-field max-md:text-foreground max-md:border"
                } ${k === "watch" && counts.watch > 0 && !active ? "text-danger" : ""}`}
              >
                <Tip text={th(`filter.${k}`)}>
                  <span>{t(`vehicleSearch.states.${k}`)}</span>
                </Tip>
                <span
                  className={`rounded-full px-2 text-xs tabular-nums ${active ? "bg-primary text-primary-foreground" : "bg-surface"}`}
                >
                  {counts[k]}
                </span>
              </Link>
            );
          })}
        </div>
      </nav>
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
          {rows.map(({ v, alerts, state, detail }) => (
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
                    className="text-link font-semibold after:absolute after:inset-0 hover:underline"
                  >
                    {v.brand} {v.model} <span className="text-muted font-normal">({v.year})</span>
                  </Link>
                  <span className="bg-surface rounded-control px-2 py-0.5 font-mono text-xs whitespace-nowrap">
                    {v.plate}
                  </span>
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
                    change={change(v)}
                  />
                </div>
                <div className="relative z-10">{pills(alerts)}</div>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div data-tour="vehicle-list">
          {/* Phone: one compact line per car (photo, name, plate, state), no sideways scroll. */}
          <ul className={`${PANEL} divide-y overflow-hidden sm:hidden`}>
            {rows.map(({ v, alerts, state, detail }) => (
              <li key={v.id} className="relative flex gap-3 p-3">
                <div className="w-20 shrink-0">
                  <VehicleImage src={v.imageUrl} sizes="5rem" kind={v.category} />
                </div>
                <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <Link
                      href={`/admin/vehicles/${v.id}`}
                      className="text-link font-semibold after:absolute after:inset-0"
                    >
                      {v.brand} {v.model}
                    </Link>
                    <span className="font-semibold whitespace-nowrap tabular-nums">
                      {formatCents(format, v.dailyRateCents)}
                    </span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="bg-surface rounded-control px-2 py-0.5 font-mono text-xs whitespace-nowrap">
                      {v.plate}
                    </span>
                    <span className="relative z-10">
                      <VehicleStateBadge
                        state={state}
                        label={t(`vehicleState.${state}`)}
                        detail={detail}
                        change={change(v)}
                      />
                    </span>
                  </div>
                  {alerts.length > 0 && <div className="relative z-10">{pills(alerts)}</div>}
                </div>
              </li>
            ))}
          </ul>
          <div className={`${PANEL} overflow-hidden px-4 py-2 max-sm:hidden`}>
            <DataTable
              rowLink
              headers={[
                t("columns.vehicle"),
                t("columns.plate"),
                { label: t("vehicleFilters.type"), hideBelow: "md" },
                { label: t("columns.dailyRate"), numeric: true },
                t("vehicleState.column"),
                t("vehicleAlerts.column"),
              ]}
              rows={rows.map(({ v, alerts, state, detail }) => [
                <Link
                  key="file"
                  href={`/admin/vehicles/${v.id}`}
                  className="group/photo text-link inline-block min-w-36 font-semibold hover:underline"
                >
                  {v.brand} {v.model} <span className="text-muted font-normal">({v.year})</span>
                  {/* Photo preview while the pointer (or keyboard focus) is on the name. Beside the
                    name, centred on the row; on the last row it grows upwards, so the table's
                    sideways-scroll box does not cut it. Not on touch screens (no hover). */}
                  {v.imageUrl && (
                    <span
                      aria-hidden="true"
                      className="bg-surface rounded-card shadow-raised pointer-events-none absolute top-1/2 left-full z-20 ml-3 hidden w-48 -translate-y-1/2 overflow-hidden border group-hover/photo:block group-focus-visible/photo:block [tr:last-child_&]:top-auto [tr:last-child_&]:bottom-0 [tr:last-child_&]:translate-y-0"
                    >
                      <VehicleImage src={v.imageUrl} sizes="12rem" kind={v.category} />
                    </span>
                  )}
                </Link>,
                <span
                  key="plate"
                  className="bg-surface rounded-control px-2 py-0.5 font-mono text-xs whitespace-nowrap"
                >
                  {v.plate}
                </span>,
                `${tc(`category.${v.category}`)} · ${tc(`fuel.${v.fuel}`)} · ${tc(`transmission.${v.transmission}`)}`,
                formatCents(format, v.dailyRateCents),
                <VehicleStateBadge
                  key="state"
                  state={state}
                  label={t(`vehicleState.${state}`)}
                  detail={detail}
                  change={change(v)}
                />,
                pills(alerts),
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
    <form
      role="search"
      className={`${FILTER_BAR} group/search grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-[minmax(12rem,1fr)_repeat(4,auto)_auto]`}
    >
      {filter.state !== "all" && <input type="hidden" name="state" value={filter.state} />}
      {filter.view !== "details" && <input type="hidden" name="view" value={filter.view} />}
      {/* On a phone the four lists fold behind "Filters" (no name: never sent with the form). */}
      <input
        id="vehicle-more-filters"
        type="checkbox"
        defaultChecked={picked > 0 || filter.sort !== VEHICLE_SORTS[0]}
        className="peer sr-only"
      />
      <div className="flex gap-2 sm:contents">
        <label className="relative min-w-0 flex-1 sm:col-span-2 lg:col-span-3 2xl:col-span-1">
          <span className="sr-only">{t("filters.search")}</span>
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
            defaultValue={filter.q}
            placeholder={t("vehicleFilters.searchPlaceholder")}
            className={`${INPUT} pl-10`}
          />
        </label>
        <label
          htmlFor="vehicle-more-filters"
          className="rounded-control border-field bg-field-background group-has-[#vehicle-more-filters:checked]/search:bg-selected group-has-[#vehicle-more-filters:checked]/search:text-selected-foreground group-has-[#vehicle-more-filters:focus-visible]/search:outline-accent inline-flex min-h-12 shrink-0 cursor-pointer items-center gap-2 border px-3 text-sm font-medium group-has-[#vehicle-more-filters:focus-visible]/search:outline-2 group-has-[#vehicle-more-filters:focus-visible]/search:outline-offset-2 sm:hidden"
        >
          <svg
            aria-hidden="true"
            viewBox="0 0 24 24"
            className="size-4"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
          >
            <path d="M4 6h16M7 12h10M10 18h4" />
          </svg>
          <span className="max-[25rem]:sr-only">{t("vehicleSearch.moreFilters")}</span>
          {picked > 0 && (
            <span className="bg-primary text-primary-foreground rounded-full px-2 text-xs tabular-nums">
              {picked}
            </span>
          )}
        </label>
        {/* Phones: the search sent by an arrow on the same line (the big button from sm). */}
        <button type="submit" className={`${BUTTON_PRIMARY} shrink-0 px-4 sm:hidden`}>
          <span className="sr-only">{t("vehicleSearch.submit")}</span>
          <span aria-hidden="true">→</span>
        </button>
      </div>
      <div className="contents max-sm:hidden max-sm:peer-checked:grid max-sm:peer-checked:grid-cols-2 max-sm:peer-checked:gap-3">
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
      <div
        className={`flex items-center gap-3 sm:col-span-2 lg:col-span-1 ${searched ? "" : "max-sm:hidden"}`}
      >
        <button type="submit" className={`${BUTTON_PRIMARY} max-lg:flex-1 max-sm:hidden`}>
          {t("vehicleSearch.submit")}
        </button>
        {searched && (
          <Link
            href={vehicleFilterHref({ state: filter.state, sort: filter.sort, view: filter.view })}
            className="text-link text-sm whitespace-nowrap underline"
          >
            {t("filters.reset")}
          </Link>
        )}
      </div>
    </form>
  );
}
