import { connection } from "next/server";
import { notFound } from "next/navigation";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { DataTable } from "@/components/data-table";
import { InfoList } from "@/components/info-list";
import { Loading } from "@/components/loading";
import { PhaseBadge } from "@/components/status-badge";
import { phaseOf } from "@/lib/booking-status";
import { ACTION_LINK, DESCRIPTION, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatDateTime } from "@/lib/date-format";
import { formatCents } from "@/lib/money";
import { logAuditAfterResponse } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { getCustomerForAdmin } from "@/server/users";
import { ClientEmail } from "@/components/admin/client-email";
import { hasRealEmail } from "@/lib/client-email";
import { PANEL, PANEL_BODY } from "@/components/admin/console-panel";

export async function generateMetadata() {
  const t = await getTranslations("CustomerAdmin");
  return { title: t("title") };
}

type Props = PageProps<"/[locale]/admin/users/[id]">;

// One customer at a glance, for staff with the CUSTOMERS right only: contact, driver details,
// licence status and bookings. Customers never reach it (requireAdmin: 404), and the licence
// number stays on the verification page.
export default function AdminCustomerPage({ params }: Props) {
  return (
    <Suspense fallback={<Loading />}>
      <Customer params={params} />
    </Suspense>
  );
}

async function Customer({ params }: Pick<Props, "params">) {
  const { user: admin } = await requireAdmin("CUSTOMERS");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const [t, tadmin, format, c] = await Promise.all([
    getTranslations("CustomerAdmin"),
    getTranslations("Admin"),
    getFormatter(),
    getCustomerForAdmin(id),
  ]);
  if (!c) notFound();
  await connection(); // "now": to come, out, late…
  const now = new Date();
  const tp = await getTranslations("BookingPhase");
  logAuditAfterResponse(admin, { action: "user.view", targetType: "user", targetId: c.id });

  // Calendar days (@db.Date, midnight UTC): formatted in UTC so the day does not shift.
  const day = (d: Date | null) =>
    d ? format.dateTime(d, { dateStyle: "medium", timeZone: "UTC" }) : "—";
  const openEnd = (await getTranslations("Common"))("openEnd");
  const when = (d: Date | null) => formatDateTime(format, d ?? openEnd);
  const address = [c.addressLine, [c.postalCode, c.city].filter(Boolean).join(" "), c.country]
    .filter(Boolean)
    .join(", ");
  const license = c.licenseVerifiedAt
    ? t("license.verified", {
        date: when(c.licenseVerifiedAt),
        by: c.licenseVerifiedByName ?? "—",
      })
    : c.licenseNumber
      ? t("license.pending")
      : t("license.missing");
  const open = c.bookings.filter((b) => b.status === "PENDING" || b.status === "CONFIRMED");
  const spentCents = c.bookings
    .filter((b) => b.status === "COMPLETED")
    .reduce((sum, b) => sum + b.totalCents, 0);

  return (
    <article className="max-w-5xl space-y-5">
      <header className="space-y-3">
        <h1 className={PAGE_TITLE}>{c.name}</h1>
        {c.deletedAt && (
          <p role="status" className={`${PANEL} border-l-danger border-l-4 px-4 py-3 font-medium`}>
            {t("deleted", { date: when(c.deletedAt) })}
          </p>
        )}
        <p className={DESCRIPTION}>
          {t("summary", {
            bookings: c.bookings.length,
            open: open.length,
            spent: formatCents(format, spentCents),
          })}
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-2">
        <section aria-labelledby="contact" className={`${PANEL_BODY} space-y-4`}>
          <h2 id="contact" className={SECTION_TITLE}>
            {t("contact")}
          </h2>
          <InfoList
            rows={[
              [
                t("email"),
                <span key="email" className="break-all">
                  <ClientEmail email={c.email} />{" "}
                  {hasRealEmail(c.email) && !c.emailVerified && `(${t("emailUnverified")})`}
                </span>,
              ],
              [t("phone"), c.phone ?? "—"],
              [t("address"), address || "—"],
              [t("since"), when(c.createdAt)],
              [t("newsletter"), c.offersOptInAt ? t("newsletterYes") : t("newsletterNo")],
              [t("role"), tadmin(`role.${c.role}`)],
            ]}
          />
        </section>
        <section aria-labelledby="driver" className={`${PANEL_BODY} space-y-4`}>
          <h2 id="driver" className={SECTION_TITLE}>
            {t("driver")}
          </h2>
          <InfoList
            rows={[
              [t("birthDate"), day(c.birthDate)],
              [t("licenseStatus"), license],
              [t("licenseExpiry"), day(c.licenseExpiresOn)],
            ]}
          />
          {c.licenseNumber && !c.licenseVerifiedAt && (
            <Link href={`/admin/verifications?user=${c.id}`} className={ACTION_LINK}>
              {t("verifyLink")}
            </Link>
          )}
        </section>
      </div>

      <section aria-labelledby="bookings" className={`${PANEL_BODY} space-y-4`}>
        <h2 id="bookings" className={SECTION_TITLE}>
          {t("bookings")}
        </h2>
        {c.bookings.length === 0 ? (
          <p className="text-muted">{t("noBookings")}</p>
        ) : (
          <DataTable
            label={t("bookings")}
            headers={[
              tadmin("columns.reference"),
              { label: tadmin("columns.vehicle"), hideBelow: "md" },
              tadmin("columns.period"),
              tadmin("columns.status"),
              { label: tadmin("columns.total"), numeric: true },
            ]}
            rows={c.bookings.map((b) => [
              <Link
                key="ref"
                href={`/admin/bookings/${b.id}`}
                className="text-link font-mono whitespace-nowrap underline"
              >
                {b.reference}
              </Link>,
              `${b.vehicle.brand} ${b.vehicle.model} · ${b.vehicle.plate}`,
              <span key="period" className="whitespace-nowrap">
                {when(b.startAt)}
                <span className="text-muted block">{when(b.endAt)}</span>
              </span>,
              <PhaseBadge key="status" phase={phaseOf(b, now)} label={tp(phaseOf(b, now))} />,
              formatCents(format, b.totalCents),
            ])}
          />
        )}
      </section>
    </article>
  );
}
