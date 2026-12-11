import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import { purgeTestDataAction, setTestDataAction } from "@/app/[locale]/developer/actions";
import { PANEL } from "@/components/admin/console-panel";
import { QuickSearch } from "@/components/admin/filter-form";
import { ClientEmail } from "@/components/admin/client-email";
import { Field } from "@/components/field";
import {
  BUTTON_DANGER_SOLID,
  BUTTON_SECONDARY,
  DESCRIPTION,
  DISCLOSURE,
  FIELD_CONTROL,
  SECTION_TITLE,
} from "@/components/ui";
import { formatDateTimeRange } from "@/lib/date-format";
import type { TestDataKind } from "@/lib/test-data";
import {
  previewBookingPurge,
  previewUserPurge,
  previewVehiclePurge,
  searchTestBookings,
  searchTestUsers,
  searchTestVehicles,
  type PurgePreview,
} from "@/server/test-data";

const OUTCOMES = [
  "marked",
  "unmarked",
  "purged",
  "unknown",
  "notTestData",
  "staff",
  "realBookings",
  "confirmMismatch",
] as const;
type Outcome = (typeof OUTCOMES)[number];
const isOutcome = (v: unknown): v is Outcome => OUTCOMES.includes(v as Outcome);
const GOOD: Outcome[] = ["marked", "unmarked", "purged"];

/**
 * Test data purge (D48), in the developer space only; the caller checks requireDeveloper().
 * Search a customer, a car or a booking (by reference), mark it as test data, then delete it with
 * everything linked.
 */
export async function TestDataPurge({ q, outcome }: { q: string; outcome?: string }) {
  const [t, tc, format, locale, users, vehicles, bookings] = await Promise.all([
    getTranslations("TestData"),
    getTranslations("Common"),
    getFormatter(),
    getLocale(),
    searchTestUsers(q),
    searchTestVehicles(q),
    searchTestBookings(q),
  ]);
  // The purge preview (counts, or why it is refused) only for marked rows: the others cannot go.
  const [userPreviews, vehiclePreviews, bookingPreviews] = await Promise.all([
    Promise.all(users.map((u) => (u.isTestData ? previewUserPurge(u.id) : null))),
    Promise.all(vehicles.map((v) => (v.isTestData ? previewVehiclePurge(v.id) : null))),
    Promise.all(bookings.map((b) => (b.isTestData ? previewBookingPurge(b.id) : null))),
  ]);
  const searched = q.trim().length >= 2;

  const row = (
    kind: TestDataKind,
    id: string,
    marked: boolean,
    title: React.ReactNode,
    detail: React.ReactNode,
    preview: PurgePreview | null,
  ) => (
    <li key={id} className="space-y-3 py-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="flex flex-wrap items-center gap-2 font-medium">
            {title}
            {marked && (
              <span className="border-warning text-warning bg-warning/10 rounded-full border px-2 py-0.5 text-xs font-semibold">
                {t("badge")}
              </span>
            )}
          </p>
          <p className="text-muted text-sm break-all">{detail}</p>
        </div>
        <form action={setTestDataAction.bind(null, locale, kind, id)}>
          <input type="hidden" name="q" value={q} />
          <input type="hidden" name="on" value={marked ? "false" : "true"} />
          <button type="submit" className={BUTTON_SECONDARY}>
            {t(marked ? "unmark" : "mark")}
          </button>
        </form>
      </div>
      {preview && !preview.ok && (
        <p className="text-danger text-sm">
          {t(`outcome.${preview.error}`)}
          {preview.references && preview.references.length > 0 && (
            <> {t("references", { list: preview.references.join(", ") })}</>
          )}
        </p>
      )}
      {preview?.ok && (
        <details className="border-danger rounded-card border p-3">
          <summary className={`${DISCLOSURE} text-danger`}>{t("purge")}</summary>
          <div className="space-y-3 pt-2 text-sm">
            <p>{t("willDelete", preview.counts)}</p>
            <p className="text-danger">{t("numberingGap")}</p>
            <form
              action={purgeTestDataAction.bind(null, locale, kind, id)}
              className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end"
            >
              <input type="hidden" name="q" value={q} />
              <Field
                label={t(
                  kind === "user"
                    ? "confirmName"
                    : kind === "vehicle"
                      ? "confirmPlate"
                      : "confirmReference",
                  { value: preview.label },
                )}
              >
                <input name="confirm" required autoComplete="off" className={FIELD_CONTROL} />
              </Field>
              <button type="submit" className={BUTTON_DANGER_SOLID}>
                {t("purgeSubmit")}
              </button>
            </form>
          </div>
        </details>
      )}
    </li>
  );

  return (
    <section
      id="test-data"
      aria-labelledby="test-data-title"
      className={`${PANEL} space-y-4 p-4 sm:p-5`}
    >
      <div className="space-y-1">
        <h2 id="test-data-title" className={SECTION_TITLE}>
          {t("title")}
        </h2>
        <p className={DESCRIPTION}>{t("intro")}</p>
      </div>
      {isOutcome(outcome) && (
        <p
          role="status"
          className={`text-sm font-medium ${GOOD.includes(outcome) ? "text-success" : "text-danger"}`}
        >
          {t(`outcome.${outcome}`)}
        </p>
      )}
      <QuickSearch
        value={q}
        placeholder={t("searchPlaceholder")}
        resetHref="/developer#test-data"
      />
      {searched && users.length === 0 && vehicles.length === 0 && bookings.length === 0 && (
        <p className="text-muted">{t("empty")}</p>
      )}
      {users.length > 0 && (
        <div>
          <h3 className="text-muted text-sm font-semibold">{t("customers")}</h3>
          <ul className="divide-y">
            {users.map((u, i) =>
              row(
                "user",
                u.id,
                u.isTestData,
                u.name,
                <>
                  <ClientEmail email={u.email} />
                  {u.phone && ` · ${u.phone}`}
                </>,
                userPreviews[i],
              ),
            )}
          </ul>
        </div>
      )}
      {vehicles.length > 0 && (
        <div>
          <h3 className="text-muted text-sm font-semibold">{t("vehicles")}</h3>
          <ul className="divide-y">
            {vehicles.map((v, i) =>
              row(
                "vehicle",
                v.id,
                v.isTestData,
                `${v.brand} ${v.model} (${v.year})`,
                <span className="font-mono">{v.plate}</span>,
                vehiclePreviews[i],
              ),
            )}
          </ul>
        </div>
      )}
      {bookings.length > 0 && (
        <div>
          <h3 className="text-muted text-sm font-semibold">{t("bookings")}</h3>
          <ul className="divide-y">
            {bookings.map((b, i) =>
              row(
                "booking",
                b.id,
                b.isTestData,
                <span className="font-mono">{b.reference}</span>,
                <>
                  {b.user.name} · <span className="font-mono">{b.vehicle.plate}</span> ·{" "}
                  {formatDateTimeRange(format, b.startAt, b.endAt ?? tc("openEnd"))}
                </>,
                bookingPreviews[i],
              ),
            )}
          </ul>
        </div>
      )}
    </section>
  );
}
