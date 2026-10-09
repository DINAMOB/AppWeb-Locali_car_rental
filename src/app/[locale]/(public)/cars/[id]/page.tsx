import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { TermsCheckbox } from "@/components/terms-checkbox";
import { Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { parseRentalSearch } from "@/lib/rental-search";
import { getActiveVehicle } from "@/server/vehicles";

type Props = PageProps<"/[locale]/cars/[id]">;

export default function CarPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <CarDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function CarDetail({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const search = parseRentalSearch(query, new Date());
  const [t, ts, tc, format, vehicle] = await Promise.all([
    getTranslations("Cars"),
    getTranslations("Search"),
    getTranslations("Common"),
    getFormatter(),
    getActiveVehicle(id),
  ]);
  if (!vehicle) notFound();

  return (
    <article className="space-y-4">
      <Link href="/cars" className="text-link text-sm underline">
        {t("back")}
      </Link>
      <p className="text-muted text-xs tracking-widest uppercase">
        {t(`category.${vehicle.category}`)} · {t(`fuel.${vehicle.fuel}`)}
      </p>
      <h1 className="text-3xl font-semibold">
        {vehicle.brand} {vehicle.model}
      </h1>
      <ul className="space-y-1">
        <li>{t("year", { year: vehicle.year })}</li>
        <li>{t("seats", { count: vehicle.seats })}</li>
        <li>{t(`transmission.${vehicle.transmission}`)}</li>
        <li className="text-lg font-semibold">
          {t("perDay", { price: formatCents(format, vehicle.dailyRateCents) })}
        </li>
        {search.kind === "valid" && (
          <li className="text-lg font-semibold">
            {ts("total", {
              price: formatCents(format, vehicle.dailyRateCents * search.days),
              days: search.days,
            })}
          </li>
        )}
        <li className="text-muted text-sm">
          {t("deposit", { amount: formatCents(format, vehicle.depositCents) })}
        </li>
      </ul>
      {/* Booking flow (checkout) is the next feature: these become its form, whose Server
          Action calls readTermsAcceptance() (src/lib/terms.ts) and stores the version. */}
      <div className="max-w-md space-y-4">
        <TermsCheckbox />
        <button
          type="button"
          disabled
          title={tc("comingSoon")}
          className="bg-primary text-primary-foreground min-h-12 rounded px-5 opacity-50"
        >
          {t("book")}
        </button>
      </div>
    </article>
  );
}
