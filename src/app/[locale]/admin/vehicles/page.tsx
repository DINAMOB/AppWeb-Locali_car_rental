import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ResultCount } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { VehicleStateBadge } from "@/components/admin/vehicle-state-badge";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { vehicleState } from "@/lib/vehicle-state";
import { BUTTON_PRIMARY, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import {
  matchesState,
  parseAdminVehicleFilter,
  VEHICLE_SORTS,
  VEHICLE_STATE_FILTERS,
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
import { connection } from "next/server";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("vehicles") };
}

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

export default async function AdminVehiclesPage({
  searchParams,
}: PageProps<"/[locale]/admin/vehicles">) {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className={PAGE_TITLE}>{t("vehicles")}</h1>
        <Link href="/admin/vehicles/new" className={BUTTON_PRIMARY}>
          {t("vehicleForm.newTitle")}
        </Link>
      </div>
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
    <details className="rounded-card border p-4">
      <summary className="cursor-pointer font-medium">
        {t("retiredList", { count: retired.length })}
      </summary>
      <ul className="mt-3 divide-y border-t">
        {retired.map((v) => (
          <li key={v.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 text-sm">
            <Link href={`/admin/vehicles/${v.id}`} className="text-link font-medium underline">
              {v.brand} {v.model} ({v.year})
            </Link>
            <span className="font-mono">{v.plate}</span>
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
  const filter = parseAdminVehicleFilter(await searchParams);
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
  const day = (iso: string) =>
    format.dateTime(new Date(iso), { dateStyle: "medium", timeZone: "UTC" });

  /** Everything that needs attention on one car, worst first. */
  const alertList = (v: (typeof vehicles)[number]) => {
    const list: { tone: PillTone; text: string }[] = [];
    const out = v.bookings[0];
    if (out && out.endAt < now) list.push({ tone: "danger", text: t("vehicleAlerts.lateReturn") });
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
      } else {
        list.push(
          a.expiresOn === null
            ? { tone: "danger", text: t("vehicleAlerts.insuranceMissing") }
            : a.overdue
              ? { tone: "danger", text: t("vehicleAlerts.insuranceExpired") }
              : { tone: "soon", text: t("vehicleAlerts.insuranceDue", { date: day(a.expiresOn) }) },
        );
      }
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
              hint={th(p.tone === "danger" ? "alertDanger" : "alertSoon")}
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
      ? t("vehicleAlerts.majorDamage")
      : (alertsOf.get(v.id) ?? []).some((x) => x.kind === "inspection" && x.overdue)
        ? t("vehicleAlerts.inspectionOverdue")
        : null;
    const state = vehicleState({
      active: v.active,
      inService: v.inService && !blocker,
      out: !!out,
      atGarage: !!garage,
    });
    const detail = out
      ? t("vehicleState.returnOn", { date: format.dateTime(out.endAt, DATE_TIME_FORMAT) })
      : garage
        ? t("vehicleState.backOn", {
            kind: ta(garage.kind),
            date: format.dateTime(garage.endAt, DATE_TIME_FORMAT),
          })
        : (blocker ?? undefined);
    return { state, detail };
  };
  const all = vehicles.map((v) => ({ v, alerts: alertList(v), ...situation(v) }));
  const match = (k: VehicleStateFilter, r: (typeof all)[number]) =>
    matchesState(k, { state: r.state, alerts: r.alerts.length });
  const counts = Object.fromEntries(
    VEHICLE_STATE_FILTERS.map((k) => [k, all.filter((r) => match(k, r)).length]),
  ) as Record<VehicleStateFilter, number>;
  const byName = (a: (typeof all)[number], b: (typeof all)[number]) =>
    `${a.v.brand} ${a.v.model}`.localeCompare(`${b.v.brand} ${b.v.model}`);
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
      <nav aria-label={t("vehicleSearch.quick")} className="flex flex-wrap gap-2">
        {VEHICLE_STATE_FILTERS.map((k) => {
          const active = filter.state === k;
          return (
            <Link
              key={k}
              href={vehicleFilterHref(filter, { state: k })}
              aria-current={active ? "page" : undefined}
              className={`rounded-control inline-flex min-h-10 items-center gap-2 border px-3 text-sm font-medium ${
                active
                  ? "bg-selected text-selected-foreground border-transparent"
                  : "border-field bg-field-background hover:border-foreground"
              } ${k === "watch" && counts.watch > 0 && !active ? "text-danger" : ""}`}
            >
              <Tip text={th(`filter.${k}`)}>
                <span>{t(`vehicleSearch.states.${k}`)}</span>
              </Tip>
              <span className="tabular-nums opacity-100">{counts[k]}</span>
            </Link>
          );
        })}
      </nav>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <ResultCount count={rows.length} />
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
        <p>{t("vehicleFilters.empty")}</p>
      ) : (
        <div data-tour="vehicle-list">
          <DataTable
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
                className="text-link inline-block min-w-36 underline"
              >
                {v.brand} {v.model} ({v.year})
              </Link>,
              <span key="plate" className="font-mono">
                {v.plate}
              </span>,
              `${tc(`category.${v.category}`)} · ${tc(`fuel.${v.fuel}`)} · ${tc(`transmission.${v.transmission}`)}`,
              formatCents(format, v.dailyRateCents),
              <VehicleStateBadge
                key="state"
                state={state}
                label={t(`vehicleState.${state}`)}
                detail={detail}
              />,
              pills(alerts),
            ])}
          />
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
  return (
    <form
      role="search"
      className="bg-surface rounded-card grid gap-3 p-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {filter.state !== "all" && <input type="hidden" name="state" value={filter.state} />}
      <label className="relative min-w-0 sm:col-span-2 lg:col-span-3">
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
      <div className="flex items-center gap-3 sm:col-span-2 lg:col-span-1">
        <button type="submit" className={`${BUTTON_PRIMARY} max-lg:flex-1`}>
          {t("vehicleSearch.submit")}
        </button>
        {searched && (
          <Link
            href={vehicleFilterHref({ state: filter.state, sort: filter.sort })}
            className="text-link text-sm whitespace-nowrap underline"
          >
            {t("filters.reset")}
          </Link>
        )}
      </div>
    </form>
  );
}
