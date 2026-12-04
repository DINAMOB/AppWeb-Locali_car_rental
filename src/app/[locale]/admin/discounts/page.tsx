import { connection } from "next/server";
import { SECTION_TITLE } from "@/components/ui";
import { ConsolePageHead, PANEL } from "@/components/admin/console-panel";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ActionButton } from "@/components/admin/action-button";
import { DiscountForm } from "@/components/admin/discount-form";
import { DataTable } from "@/components/data-table";
import { Loading } from "@/components/loading";
import { pickTab, TabLinks } from "@/components/tab-links";
import { Tip } from "@/components/tip";
import { Link } from "@/i18n/navigation";
import { calendarDayDate, durationKind, weekdayDate } from "@/lib/discount";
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

const TABS = ["active", "create", "past"] as const;

export default async function AdminDiscountsPage({
  searchParams,
}: PageProps<"/[locale]/admin/discounts">) {
  const t = await getTranslations("Discounts");
  return (
    <section className="space-y-5">
      <ConsolePageHead title={t("title")} />
      <Suspense fallback={<Loading />}>
        <Discounts searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

async function Discounts({
  searchParams,
}: Pick<PageProps<"/[locale]/admin/discounts">, "searchParams">) {
  await requireAdmin("MARKETING");
  const tab = pickTab((await searchParams).tab, TABS);
  await connection(); // request-time work: "now" below must not be frozen at prerender
  const now = new Date();
  const th = await getTranslations("Hints");
  const [t, g, tc, format, discounts, vehicles, requests, subscribers] = await Promise.all([
    getTranslations("Discounts"),
    getTranslations("Discounts.guided"),
    getTranslations("Cars"),
    getFormatter(),
    listAllDiscounts(),
    listAllVehicles(),
    listPendingDiscountRequests(),
    countSubscribers(),
  ]);

  const day = (date: Date) => format.dateTime(date, { dateStyle: "medium" });
  const isRunning = (d: (typeof discounts)[number]) => d.active && !(d.endsAt && d.endsAt <= now);
  const statusKey = (d: (typeof discounts)[number]) =>
    !d.active ? "inactive" : d.endsAt && d.endsAt <= now ? "ended" : "active";
  const status = (d: (typeof discounts)[number]) => {
    if (!d.active) return t("status.inactive");
    return d.endsAt && d.endsAt <= now ? t("status.ended") : t("status.active");
  };
  /** "sur toute la flotte, pour tous les clients, dès 7 jours de location, sur tous les départs". */
  const rule = (d: (typeof discounts)[number]) => {
    const on = d.vehicle
      ? `${d.vehicle.brand} ${d.vehicle.model} (${d.vehicle.plate})`
      : d.category
        ? tc(`category.${d.category}`)
        : g("summary.scopeAll");
    const kind = durationKind(d.minDays, d.maxDays);
    const length =
      kind === "any"
        ? g("summary.anyDuration")
        : kind === "from"
          ? g("summary.from", { min: d.minDays })
          : kind === "exact"
            ? g("summary.exact", { min: d.minDays })
            : kind === "upTo"
              ? g("summary.upTo", { max: d.maxDays ?? d.minDays })
              : g("summary.between", { min: d.minDays, max: d.maxDays ?? d.minDays });
    const until = d.endsAt && day(new Date(d.endsAt.getTime() - 1));
    const from = d.startsAt && day(d.startsAt);
    const when =
      d.days.length > 0
        ? g("summary.datesList", {
            days: format.list(d.days.map((x) => day(calendarDayDate(x)))),
          })
        : from && until
          ? g("summary.datesBetween", { from, until })
          : from
            ? g("summary.datesFrom", { from })
            : until
              ? g("summary.datesUntil", { until })
              : g("summary.always");
    return [
      t("cardOn", { scope: on }),
      d.user ? g("summary.oneClient", { email: d.user.name }) : g("summary.allClients"),
      length,
      when,
      ...(d.weekdays.length > 0
        ? [
            g("summary.weekdays", {
              days: format.list(
                d.weekdays.map((n) => format.dateTime(weekdayDate(n), { weekday: "long" })),
                { type: "disjunction" },
              ),
            }),
          ]
        : []),
    ].join(", ");
  };
  const running = discounts.filter(isRunning);
  const past = discounts.filter((d) => !isRunning(d));

  /** Same audience as announceDiscount: all subscribers, or the customer of a personal one. */
  const audience = (d: (typeof discounts)[number]) => {
    if (!d.user) return subscribers;
    return d.user.offersOptInAt && d.user.emailVerified && !d.user.deletedAt ? 1 : 0;
  };

  const tabs = (
    <TabLinks
      look="pills"
      label={t("title")}
      current={tab}
      tabs={[
        {
          key: "active",
          label: t("tabs.active"),
          href: "/admin/discounts",
          count: running.length,
        },
        { key: "create", label: t("tabs.create"), href: "/admin/discounts?tab=create" },
        {
          key: "past",
          label: t("tabs.past"),
          href: "/admin/discounts?tab=past",
          count: past.length,
        },
      ]}
    />
  );

  if (tab === "create") {
    return (
      <div className="space-y-5">
        {tabs}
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
      </div>
    );
  }

  const list = tab === "past" ? past : running;
  return (
    <div className="space-y-5">
      {tabs}
      {tab === "active" && requests.length > 0 && (
        <section className={`${PANEL} border-l-warning space-y-3 border-l-4 p-4 sm:p-5`}>
          <h2 className={SECTION_TITLE}>
            {t("requests.title")}{" "}
            <span className="text-muted text-base font-normal">({requests.length})</span>
          </h2>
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
                className="text-link font-mono whitespace-nowrap underline"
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
      {list.length === 0 ? (
        <p className={`${PANEL} text-muted p-6 text-center`}>
          {t(tab === "past" ? "emptyPast" : "empty")}{" "}
          {tab === "active" && (
            <Link href="/admin/discounts?tab=create" className="text-link underline">
              {t("tabs.create")}
            </Link>
          )}
        </p>
      ) : (
        <section aria-labelledby="discount-list" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h2 id="discount-list" className={SECTION_TITLE}>
              {t(tab === "past" ? "tabs.past" : "tabs.active")}{" "}
              <span className="text-muted text-base font-normal">({list.length})</span>
            </h2>
            {tab === "active" && (
              <p className="text-muted text-sm">{t("subscribers", { count: subscribers })}</p>
            )}
          </div>
          {/* One card per discount: the percent and how it is obtained first, its conditions as
              labelled tags, then the figures and the actions. */}
          <ul className={`${PANEL} divide-y overflow-hidden`}>
            {list.map((d) => {
              const running = isRunning(d);
              return (
                <li
                  key={d.id}
                  className={`grid gap-4 p-4 sm:grid-cols-[6rem_minmax(0,1fr)_auto] sm:items-center sm:p-5 ${running ? "" : "bg-surface"}`}
                >
                  {/* The percent, big: what the customer gets, read first. */}
                  <span
                    className={`rounded-card flex h-16 w-24 items-center justify-center text-2xl font-semibold tabular-nums ${running ? "bg-primary text-primary-foreground" : "bg-background text-muted border"}`}
                  >
                    −{d.percent} %
                  </span>

                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="mr-1 font-semibold break-words">{d.name}</p>
                      {/* D42: green = running, grey = ended or switched off. */}
                      <Tip text={th(`discount.${statusKey(d)}`)} focusable align="start">
                        <span
                          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${running ? "border-success text-success bg-success/10" : "border-line text-muted"}`}
                        >
                          <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                          {status(d)}
                        </span>
                      </Tip>
                      {d.code ? (
                        <Tip text={th("discount.code")} focusable>
                          <span className="rounded-control border px-2 py-0.5 text-xs">
                            {t("cardCode")}{" "}
                            <span className="font-mono font-semibold">{d.code}</span>
                          </span>
                        </Tip>
                      ) : (
                        <Tip text={th("discount.auto")} focusable>
                          <span className="text-muted rounded-control border px-2 py-0.5 text-xs">
                            {t("noCode")}
                          </span>
                        </Tip>
                      )}
                      {d.user && (
                        <span className="rounded-control border px-2 py-0.5 text-xs">
                          {t("cardPersonal", { name: d.user.name })}
                        </span>
                      )}
                    </div>
                    {/* The rule in one sentence, the way a customer would hear it. */}
                    <p className="text-sm first-letter:uppercase">{rule(d)}.</p>
                    <p className="text-muted text-xs">
                      {t("bookingsCount", { count: d._count.bookings })}
                      {d.announcedAt && ` · ${t("announcedOn", { date: day(d.announcedAt) })}`}
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2 sm:flex-col sm:items-stretch">
                    {!d.announcedAt && running && audience(d) > 0 && (
                      <ActionButton
                        label={t("announce", { count: audience(d) })}
                        confirm={t("announceConfirm", { count: audience(d) })}
                        action={announceDiscountAction.bind(null, d.id)}
                      />
                    )}
                    <ActionButton
                      variant={d.active ? "danger" : "secondary"}
                      label={t(d.active ? "deactivate" : "activate")}
                      confirm={d.active ? t("deactivateConfirm") : undefined}
                      action={setDiscountActiveAction.bind(null, d.id, !d.active)}
                    />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
