import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, INFO_TERM, INFO_VALUE, LABEL, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { DATE_TIME_FORMAT } from "@/lib/date-format";
import { agencyDateTime } from "@/lib/rental-search";
import { normalizePlate } from "@/lib/vehicle-form";
import { logAuditAfterResponse } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { findDriversAt } from "@/server/driver-lookup";
import { DateField } from "@/components/date-field";

export async function generateMetadata() {
  const t = await getTranslations("Antai");
  return { title: t("title") };
}

const INPUT = "rounded-control border-field bg-field-background w-full border px-3 py-2";

export default async function DriverLookupPage({
  searchParams,
}: PageProps<"/[locale]/admin/drivers">) {
  const t = await getTranslations("Antai");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      <p className="text-muted max-w-prose text-sm">{t("intro")}</p>
      <Suspense fallback={<Loading />}>
        <Lookup searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

const text = (v: string | string[] | undefined) => (typeof v === "string" ? v : "");

async function Lookup({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin/drivers">["searchParams"];
}) {
  const { user } = await requireAdmin("CUSTOMERS");
  const [t, format, query] = await Promise.all([
    getTranslations("Antai"),
    getFormatter(),
    searchParams,
  ]);
  const values = { plate: text(query.plate), date: text(query.date), time: text(query.time) };
  const searched = Boolean(values.plate || values.date);
  const plate = normalizePlate(values.plate);
  // No time given: midday, the "nearby" bookings of that day show anyway.
  const instant = agencyDateTime(values.date, values.time || "12:00");
  const results = plate && instant ? await findDriversAt(plate, instant) : null;
  if (results) {
    // Who looked up which car and day, and whose bookings it showed (not their details).
    logAuditAfterResponse(user, {
      action: "driver.lookup",
      targetType: "vehicle",
      details: {
        plate,
        date: values.date,
        time: values.time || null,
        bookings: results.map((b) => b.id),
      },
    });
  }
  const when = (d: Date) => format.dateTime(d, DATE_TIME_FORMAT);
  // @db.Date values: midnight UTC, formatted in UTC so the day does not shift.
  const day = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: "UTC" });

  return (
    <div className="space-y-8">
      {/* GET form: the search stays in the URL, staff can reload it. */}
      <form className="bg-surface rounded-card grid gap-4 p-4 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_1fr_8rem_auto]">
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("plate")}</span>
          <input
            name="plate"
            required
            defaultValue={values.plate}
            className={`${INPUT} font-mono uppercase`}
          />
        </label>
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("date")}</span>
          <DateField name="date" required defaultValue={values.date} />
        </label>
        <label className="block">
          <span className={`${LABEL} text-muted mb-1 block`}>{t("time")}</span>
          <input type="time" name="time" defaultValue={values.time} className={INPUT} />
        </label>
        <button type="submit" className={BUTTON_PRIMARY}>
          {t("search")}
        </button>
      </form>

      {searched && !results && <p className="text-danger">{t("invalid")}</p>}
      {results && results.length === 0 && <p>{t("none")}</p>}
      {results && results.length > 0 && (
        <ul className="space-y-4">
          {results.map((b) => (
            <li
              key={b.id}
              className={`rounded-card space-y-2 border p-4 ${b.atOffence ? "border-accent" : ""}`}
            >
              <p className={`${LABEL} ${b.atOffence ? "text-link" : "text-muted"}`}>
                {t(b.atOffence ? "atOffence" : "nearby")}
              </p>
              <p className="text-sm">
                <Link href={`/admin/bookings/${b.id}`} className="text-link font-mono underline">
                  {b.reference}
                </Link>{" "}
                · {b.vehicle.brand} {b.vehicle.model} · {b.vehicle.plate}
              </p>
              <p className="text-sm">
                {t("booked", { start: when(b.startAt), end: when(b.endAt) })}
                {b.pickup && ` · ${t("pickedUp", { date: when(b.pickup) })}`}
                {b.returned && ` · ${t("returned", { date: when(b.returned) })}`}
              </p>
              <dl className="grid gap-x-6 gap-y-1 text-sm sm:grid-cols-[12rem_1fr]">
                <dt className={INFO_TERM}>{t("driver")}</dt>
                <dd className={INFO_VALUE}>{b.driverName ?? b.user.name}</dd>
                <dt className={INFO_TERM}>{t("birthDate")}</dt>
                <dd className={INFO_VALUE}>{b.driverBirthDate ? day(b.driverBirthDate) : "—"}</dd>
                <dt className={INFO_TERM}>{t("address")}</dt>
                <dd className={INFO_VALUE}>{b.driverAddress ?? "—"}</dd>
                <dt className={INFO_TERM}>{t("licenseNumber")}</dt>
                <dd className={`${INFO_VALUE} font-mono`}>
                  {b.driverLicenseNumber ?? b.user.licenseNumber ?? "—"}
                </dd>
              </dl>
              {b.driverName === null && <p className="text-danger text-xs">{t("noSnapshot")}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
