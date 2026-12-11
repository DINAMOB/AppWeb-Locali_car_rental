import { getFormatter, getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { ConsolePageHead, PANEL_BODY } from "@/components/admin/console-panel";
import { OptionForm } from "@/components/admin/option-form";
import { Loading } from "@/components/loading";
import { SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { requireAdmin } from "@/server/auth";
import { listCatalogueOptions, listPackages } from "@/server/rental-options";
import { saveOptionAction, savePackageAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Admin.options");
  return { title: t("catalogueTitle") };
}

/**
 * Catalogue of the global rental options (D47): created once here (a baby seat), then switched
 * on car by car from each vehicle page. A car's own options (the Duster's roof tent) live on its
 * page only.
 */
export default function RentalOptionsPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Catalogue />
    </Suspense>
  );
}

async function Catalogue() {
  await requireAdmin("FLEET");
  await connection();
  const [t, format, options, packages] = await Promise.all([
    getTranslations("Admin.options"),
    getFormatter(),
    listCatalogueOptions(),
    listPackages(),
  ]);
  const euros = (cents: number) => (cents / 100).toFixed(2).replace(".", ",");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("catalogueTitle")} description={t("catalogueIntro")}>
        <Link href="/admin/vehicles" className="text-link text-sm underline">
          {t("backToFleet")}
        </Link>
      </ConsolePageHead>
      <div data-tour="option-catalogue" className={`${PANEL_BODY} space-y-4`}>
        <h2 className={SECTION_TITLE}>
          {t("catalogueList")}{" "}
          <span className="text-muted text-base font-normal">({options.length})</span>
        </h2>
        {options.length === 0 ? (
          <p className="text-muted text-sm">{t("catalogueEmpty")}</p>
        ) : (
          <ul className="divide-y border-t">
            {options.map((o) => (
              <li key={o.id} className="space-y-2 py-3">
                <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className="font-medium">{o.name}</span>
                  <span className="tabular-nums">
                    {t("perDay", { amount: formatCents(format, o.dailyRateCents) })}
                  </span>
                  <span className="text-muted text-sm">
                    {t("enabledOn", { count: o._count.enabledOn })}
                  </span>
                  {!o.active && (
                    <span className="rounded-control border px-2 py-0.5 text-xs">
                      {t("inactive")}
                    </span>
                  )}
                </p>
                {o.description && <p className="text-muted text-sm">{o.description}</p>}
                <OptionForm
                  action={saveOptionAction.bind(null, null, o.id)}
                  current={{
                    name: o.name,
                    description: o.description,
                    price: euros(o.dailyRateCents),
                    active: o.active,
                  }}
                  openLabel={t("edit")}
                />
              </li>
            ))}
          </ul>
        )}
        <OptionForm action={saveOptionAction.bind(null, null, null)} openLabel={t("add")} />
      </div>

      {/* Packages (D54): one price for the whole rental, offered with every car. */}
      <div data-tour="option-packages" className={`${PANEL_BODY} space-y-4`}>
        <div className="space-y-1">
          <h2 className={SECTION_TITLE}>
            {t("packagesTitle")}{" "}
            <span className="text-muted text-base font-normal">({packages.length})</span>
          </h2>
          <p className="text-muted text-sm">{t("packagesIntro")}</p>
        </div>
        {packages.length === 0 ? (
          <p className="text-muted text-sm">{t("packagesEmpty")}</p>
        ) : (
          <ul className="divide-y border-t">
            {packages.map((o) => (
              <li key={o.id} className="space-y-2 py-3">
                <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
                  <span className="font-medium">{o.name}</span>
                  <span className="tabular-nums">
                    {t("flat", { amount: formatCents(format, o.dailyRateCents) })}
                  </span>
                  {!o.active && (
                    <span className="rounded-control border px-2 py-0.5 text-xs">
                      {t("inactive")}
                    </span>
                  )}
                </p>
                {o.description && <p className="text-muted text-sm">{o.description}</p>}
                <OptionForm
                  flat
                  action={savePackageAction.bind(null, o.id)}
                  current={{
                    name: o.name,
                    description: o.description,
                    price: euros(o.dailyRateCents),
                    active: o.active,
                  }}
                  openLabel={t("edit")}
                />
              </li>
            ))}
          </ul>
        )}
        <OptionForm flat action={savePackageAction.bind(null, null)} openLabel={t("addPackage")} />
      </div>
    </section>
  );
}
