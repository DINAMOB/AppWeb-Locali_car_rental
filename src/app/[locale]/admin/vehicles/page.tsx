import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { FilterForm, ResultCount, SearchField, SelectField } from "@/components/admin/filter-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, LABEL, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { isFiltered } from "@/lib/admin-filters";
import {
  parseAdminVehicleFilter,
  VEHICLE_STATUSES,
  type AdminVehicleFilter,
} from "@/lib/admin-vehicle-filter";
import { formatCents } from "@/lib/money";
import { FUEL_TYPES, TRANSMISSIONS, VEHICLE_CATEGORIES } from "@/lib/rental-search";
import { requireAdmin } from "@/server/auth";
import { listAllVehicles } from "@/server/vehicles";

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
    </section>
  );
}

async function VehicleTable({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/vehicles">["searchParams"];
}) {
  await requireAdmin("FLEET");
  const filter = parseAdminVehicleFilter(await searchParams);
  const [t, tc, format, vehicles] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Cars"),
    getFormatter(),
    listAllVehicles(filter),
  ]);
  return (
    <div className="space-y-4">
      <Filters filter={filter} />
      <ResultCount count={vehicles.length} />
      {vehicles.length === 0 ? (
        <p>{t("vehicleFilters.empty")}</p>
      ) : (
        <DataTable
          headers={[
            t("columns.vehicle"),
            t("columns.plate"),
            { label: t("vehicleFilters.type"), hideBelow: "md" },
            { label: t("columns.dailyRate"), numeric: true },
            { label: t("columns.active"), hideBelow: "sm" },
            { label: t("columns.openDamages"), numeric: true },
          ]}
          rows={vehicles.map((v) => [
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
            t(v.active ? "yes" : "no"),
            <span
              key="damages"
              className={`tabular-nums ${v._count.damages > 0 ? "text-danger font-semibold" : ""}`}
            >
              {v._count.damages}
            </span>,
          ])}
        />
      )}
    </div>
  );
}

async function Filters({ filter }: { filter: AdminVehicleFilter }) {
  const [t, tc] = await Promise.all([getTranslations("Admin"), getTranslations("Cars")]);
  return (
    <FilterForm
      resetHref="/admin/vehicles"
      filtered={isFiltered(filter)}
      extra={
        <label className="flex items-center gap-3 text-sm">
          <input
            type="checkbox"
            name="damaged"
            value="1"
            defaultChecked={filter.damaged}
            className="accent-link size-5"
          />
          {t("vehicleFilters.damaged")}
        </label>
      }
    >
      <SearchField value={filter.q} placeholder={t("vehicleFilters.searchPlaceholder")} />
      <SelectField
        name="category"
        label={t("vehicleForm.category")}
        value={filter.category}
        options={VEHICLE_CATEGORIES.map((c) => ({ value: c, label: tc(`category.${c}`) }))}
      />
      <SelectField
        name="fuel"
        label={t("vehicleForm.fuel")}
        value={filter.fuel}
        options={FUEL_TYPES.map((f) => ({ value: f, label: tc(`fuel.${f}`) }))}
      />
      <SelectField
        name="transmission"
        label={t("vehicleForm.transmission")}
        value={filter.transmission}
        options={TRANSMISSIONS.map((g) => ({ value: g, label: tc(`transmission.${g}`) }))}
      />
      {/* Not a SelectField: "all" is a real value here, the default. */}
      <label className="block min-w-0">
        <span className={`${LABEL} text-muted mb-1 block`}>{t("vehicleFilters.status")}</span>
        <select name="status" defaultValue={filter.status} className={INPUT}>
          {VEHICLE_STATUSES.map((s) => (
            <option key={s} value={s}>
              {t(`vehicleFilters.statuses.${s}`)}
            </option>
          ))}
        </select>
      </label>
    </FilterForm>
  );
}
