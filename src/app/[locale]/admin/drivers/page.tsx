import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import {
  BUTTON_PRIMARY,
  FIELD_CONTROL,
  FIELD_PICKER,
  INFO_TERM,
  INFO_VALUE,
  LABEL,
} from "@/components/ui";
import { Field } from "@/components/field";
import { PlateInput } from "@/components/plate-input";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { agencyDateTime } from "@/lib/rental-search";
import { normalizePlate } from "@/lib/vehicle-form";
import { logAuditAfterResponse } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { findDriversAt } from "@/server/driver-lookup";
import { DateField } from "@/components/date-field";
import { ConsolePageHead, FILTER_BAR, PANEL } from "@/components/admin/console-panel";

export async function generateMetadata() {
  const t = await getTranslations("Antai");
  return { title: t("title") };
}

export default async function DriverLookupPage({
  searchParams,
}: PageProps<"/[locale]/admin/drivers">) {
  const t = await getTranslations("Antai");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("title")} description={t("intro")} />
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
  const openEnd = (await getTranslations("Common"))("openEnd");
  const when = (d: Date | null) => formatDateTime(format, d ?? openEnd);
  // @db.Date values: midnight UTC, formatted in UTC so the day does not shift.
  const day = (d: Date) => format.dateTime(d, { dateStyle: "medium", timeZone: "UTC" });

  return (
    <div className="space-y-5">
      {/* GET form: the search stays in the URL, staff can reload it. */}
      <form
        className={`${FILTER_BAR} grid gap-4 sm:grid-cols-2 sm:items-end lg:grid-cols-[1fr_1fr_8rem_auto]`}
      >
        <Field label={t("plate")}>
          <PlateInput
            name="plate"
            required
            defaultValue={values.plate}
            className={`${FIELD_CONTROL} font-mono uppercase`}
          />
        </Field>
        <Field label={t("date")}>
          <DateField name="date" required defaultValue={values.date} className={FIELD_PICKER} />
        </Field>
        <Field label={t("time")}>
          <input type="time" name="time" defaultValue={values.time} className={FIELD_CONTROL} />
        </Field>
        <button type="submit" className={BUTTON_PRIMARY}>
          {t("search")}
        </button>
      </form>

      {searched && !results && (
        <p role="alert" className={`${PANEL} border-l-danger text-danger border-l-4 px-4 py-3`}>
          {t("invalid")}
        </p>
      )}
      {results && results.length === 0 && (
        <p className={`${PANEL} text-muted p-6 text-center`}>{t("none")}</p>
      )}
      {results && results.length > 0 && (
        <ul className="space-y-4">
          {results.map((b) => (
            <li
              key={b.id}
              className={`${PANEL} space-y-2 p-4 sm:p-5 ${b.atOffence ? "border-l-accent border-l-4" : ""}`}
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
              {b.driverName === null && <p className="text-danger text-sm">{t("noSnapshot")}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
