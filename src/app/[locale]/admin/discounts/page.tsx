import { connection } from "next/server";
import { PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { DiscountForm } from "@/components/admin/discount-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { Link } from "@/i18n/navigation";
import { durationKind } from "@/lib/discount";
import { formatCents } from "@/lib/money";
import { VEHICLE_CATEGORIES } from "@/lib/rental-search";
import { requireAdmin } from "@/server/auth";
import { listPendingDiscountRequests } from "@/server/discount-requests";
import { countSubscribers } from "@/server/newsletter";
import { listAllDiscounts } from "@/server/discounts";
import { listAllVehicles } from "@/server/vehicles";
import {
  announceDiscountAction,
  decideDiscountRequestAction,
  setDiscountActiveAction,
} from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Discounts");
  return { title: t("title") };
}

export default async function AdminDiscountsPage() {
  const t = await getTranslations("Discounts");
  return (
    <section className="space-y-6">
      <header className="space-y-2">
        <h1 className={PAGE_TITLE}>{t("title")}</h1>
        <p className="text-muted max-w-prose text-sm">{t("intro")}</p>
      </header>
      <Suspense fallback={<Loading />}>
        <Discounts />
      </Suspense>
    </section>
  );
}

async function Discounts() {
  await requireAdmin("MARKETING");
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const now = new Date();
  const [t, tc, format, discounts, vehicles, requests, subscribers] = await Promise.all([
    getTranslations("Discounts"),
    getTranslations("Cars"),
    getFormatter(),
    listAllDiscounts(),
    listAllVehicles(),
    listPendingDiscountRequests(),
    countSubscribers(),
  ]);

  const day = (date: Date) => format.dateTime(date, { dateStyle: "medium" });
  const period = (d: (typeof discounts)[number]) => {
    // endsAt is exclusive: the last day is the one before that midnight.
    const until = d.endsAt && day(new Date(d.endsAt.getTime() - 1));
    const from = d.startsAt && day(d.startsAt);
    if (from && until) return t("periodBetween", { from, until });
    if (until) return t("periodUntil", { until });
    if (from) return t("periodFrom", { from });
    return t("periodAlways");
  };
  const scope = (d: (typeof discounts)[number]) => {
    if (d.vehicle) return `${d.vehicle.brand} ${d.vehicle.model} (${d.vehicle.plate})`;
    return d.category ? tc(`category.${d.category}`) : t("scopeAll");
  };
  const duration = (d: (typeof discounts)[number]) => {
    const kind = durationKind(d.minDays, d.maxDays);
    return t(`duration.${kind}`, { min: d.minDays, max: d.maxDays ?? 0 });
  };
  const status = (d: (typeof discounts)[number]) => {
    if (!d.active) return t("status.inactive");
    return d.endsAt && d.endsAt <= now ? t("status.ended") : t("status.active");
  };

  /** Same audience as announceDiscount: all subscribers, or the customer of a personal one. */
  const audience = (d: (typeof discounts)[number]) => {
    if (!d.user) return subscribers;
    return d.user.offersOptInAt && d.user.emailVerified && !d.user.deletedAt ? 1 : 0;
  };
  const announce = (d: (typeof discounts)[number]) => {
    if (d.announcedAt) return t("announcedOn", { date: day(d.announcedAt) });
    if (!d.active || (d.endsAt && d.endsAt <= now)) return "—";
    const count = audience(d);
    if (count === 0) return t("noSubscribers");
    return (
      <ActionButton
        key="announce"
        label={t("announce", { count })}
        confirm={t("announceConfirm", { count })}
        action={announceDiscountAction.bind(null, d.id)}
      />
    );
  };

  return (
    <div className="space-y-8">
      <p className="text-sm">{t("subscribers", { count: subscribers })}</p>
      {requests.length > 0 && (
        <section className="space-y-3">
          <h2 className={SECTION_TITLE}>{t("requests.title")}</h2>
          <p className="text-muted max-w-prose text-sm">{t("requests.intro")}</p>
          <DataTable
            headers={[
              t("requests.booking"),
              t("columns.client"),
              t("requests.vehicle"),
              t("requests.price"),
              { label: t("columns.actions"), srOnly: true },
            ]}
            rows={requests.map((r) => [
              <Link
                key="booking"
                href={`/admin/bookings/${r.booking.id}`}
                className="text-link underline"
              >
                {r.booking.reference}
              </Link>,
              `${r.booking.user.name} (${r.booking.user.email})`,
              `${r.booking.vehicle.brand} ${r.booking.vehicle.model}`,
              <span key="price" className="tabular-nums">
                {t("requests.priceValue", {
                  percent: r.percent,
                  previous: formatCents(format, r.previousTotalCents),
                  total: formatCents(format, r.totalCents),
                })}
              </span>,
              <div key="decide" className="flex flex-wrap gap-2">
                <ActionButton
                  variant="primary"
                  label={t("requests.approve")}
                  confirm={t("requests.approveConfirm")}
                  action={decideDiscountRequestAction.bind(null, r.id, true)}
                />
                <ActionButton
                  variant="danger"
                  label={t("requests.reject")}
                  confirm={t("requests.rejectConfirm")}
                  action={decideDiscountRequestAction.bind(null, r.id, false)}
                />
              </div>,
            ])}
          />
        </section>
      )}
      <DiscountForm
        categories={VEHICLE_CATEGORIES.map((c) => ({
          value: `category:${c}`,
          label: tc(`category.${c}`),
        }))}
        vehicles={vehicles.map((v) => ({
          value: `vehicle:${v.id}`,
          label: `${v.brand} ${v.model} (${v.plate})`,
        }))}
      />
      {discounts.length === 0 ? (
        <p>{t("empty")}</p>
      ) : (
        <DataTable
          label={t("title")}
          headers={[
            t("columns.name"),
            { label: t("columns.percent"), numeric: true },
            { label: t("columns.duration"), hideBelow: "md" },
            { label: t("columns.scope"), hideBelow: "md" },
            { label: t("columns.client"), hideBelow: "md" },
            t("columns.period"),
            { label: t("columns.bookings"), numeric: true, hideBelow: "sm" },
            t("columns.status"),
            t("columns.announce"),
            { label: t("columns.actions"), srOnly: true },
          ]}
          rows={discounts.map((d) => [
            d.name,
            <span key="percent" className="tabular-nums">
              {t("percentValue", { percent: d.percent })}
            </span>,
            duration(d),
            scope(d),
            d.user ? `${d.user.name} (${d.user.email})` : t("clientAll"),
            period(d),
            d._count.bookings,
            status(d),
            announce(d),
            <ActionButton
              key="toggle"
              variant={d.active ? "danger" : "secondary"}
              label={t(d.active ? "deactivate" : "activate")}
              confirm={d.active ? t("deactivateConfirm") : undefined}
              action={setDiscountActiveAction.bind(null, d.id, !d.active)}
            />,
          ])}
        />
      )}
    </div>
  );
}
