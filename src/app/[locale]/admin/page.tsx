import { connection } from "next/server";
import { NextIntlClientProvider } from "next-intl";
import { getFormatter, getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import {
  AdminAgenda,
  countFleetWatch,
  countPriorities,
  FleetMaintenance,
  FleetWatch,
} from "@/components/admin/agenda";
import { pickTab, TabLinks } from "@/components/tab-links";
import { Loading } from "@/components/loading";
import { LABEL, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { getAdminAccess } from "@/server/auth";
import { getRentalDashboard } from "@/server/dashboard";
import { vapidPublicKey } from "@/server/staff-alerts";
import { PushAlertsToggle } from "@/components/admin/push-alerts-toggle";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("dashboard") };
}

// The agency's control screen, like a rental management tool: where the cars are now, how full
// the fleet is, the month's money, what waits for a decision, then the cars to service and the
// day's departures and returns. Every figure opens the page where it is dealt with.
export default async function AdminPage({ searchParams }: PageProps<"/[locale]/admin">) {
  const t = await getTranslations("Dashboard");
  return (
    <section className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className={PAGE_TITLE}>{t("title")}</h1>
          <Suspense fallback={null}>
            <Today />
          </Suspense>
        </div>
      </header>
      <Suspense fallback={<Loading />}>
        <Tabs searchParams={searchParams} />
      </Suspense>
      <Suspense fallback={null}>
        <PushAlerts />
      </Suspense>
    </section>
  );
}

/** Booking alerts on this phone (D39): staff who take bookings, when the server has the keys. */
async function PushAlerts() {
  const { can } = await getAdminAccess();
  const publicKey = vapidPublicKey();
  if (!can("BOOKINGS") || !publicKey) return null;
  const { StaffAlerts } = await getMessages();
  return (
    <NextIntlClientProvider messages={{ StaffAlerts }}>
      <PushAlertsToggle publicKey={publicKey} />
    </NextIntlClientProvider>
  );
}

async function Today() {
  await connection(); // "today" must not be frozen at prerender
  const format = await getFormatter();
  return (
    <p className="text-muted first-letter:uppercase">
      {format.dateTime(new Date(), { dateStyle: "full" })}
    </p>
  );
}

type Tone = "good" | "busy" | "warn" | "quiet";
const TONE: Record<Tone, string> = {
  good: "border-l-accent",
  busy: "border-l-foreground",
  warn: "border-l-danger",
  quiet: "border-l-line",
};

/** One figure: big number, what it counts, a hint; the whole tile opens its page. */
function Tile({
  label,
  value,
  hint,
  href,
  tone = "quiet",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  tone?: Tone;
}) {
  const body = (
    <>
      <span className={`${LABEL} text-muted block`}>{label}</span>
      <span className="mt-1 block text-3xl font-semibold tracking-tight whitespace-nowrap tabular-nums">
        {value}
      </span>
      {hint && <span className="text-muted mt-1 block text-sm">{hint}</span>}
    </>
  );
  const box = `bg-surface rounded-card block h-full border-l-4 p-4 ${TONE[tone]}`;
  return (
    <li>
      {href ? (
        <Link href={href} className={`${box} hover:shadow-card transition-shadow`}>
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

const GRID = "grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5";
const GRID_6 = "grid grid-cols-2 gap-3 sm:grid-cols-3 2xl:grid-cols-6";

async function Figures() {
  const { can } = await getAdminAccess();
  await connection(); // "now" below must not be frozen at prerender
  const [t, format, d] = await Promise.all([
    getTranslations("Dashboard"),
    getFormatter(),
    getRentalDashboard(new Date()),
  ]);
  const fleet = can("FLEET") ? true : undefined;
  const bookingsHref = can("BOOKINGS") ? "/admin/bookings" : undefined;
  const percent = (n: number) => format.number(n / 100, { style: "percent" });

  return (
    <div className="space-y-8">
      <section aria-labelledby="fleet-now" className="space-y-3">
        <h2 id="fleet-now" className={SECTION_TITLE}>
          {t("fleetNow", { total: d.fleet.total })}
        </h2>
        <ul className={GRID}>
          <Tile
            label={t("available")}
            // Every figure opens the list it counts, already filtered.
            value={d.fleet.available}
            hint={t("availableHint")}
            href={fleet && "/admin/vehicles?state=available"}
            tone="good"
          />
          <Tile
            label={t("rented")}
            value={d.fleet.rented}
            hint={d.overdue > 0 ? t("overdue", { count: d.overdue }) : t("rentedHint")}
            href={fleet && "/admin/vehicles?state=rented"}
            tone={d.overdue > 0 ? "warn" : "busy"}
          />
          <Tile
            label={t("atGarage")}
            value={d.fleet.atGarage}
            hint={t("atGarageHint")}
            href={fleet && "/admin/vehicles?state=atGarage"}
          />
          <Tile
            label={t("stopped")}
            value={d.fleet.stopped}
            hint={t("stoppedHint")}
            href={fleet && "/admin/vehicles?state=outOfService"}
            tone={d.fleet.stopped > 0 ? "warn" : "quiet"}
          />
          <Tile
            label={t("occupancyNow")}
            value={percent(d.fleet.total ? Math.round((d.fleet.rented / d.fleet.total) * 100) : 0)}
            hint={t("occupancyNowHint", { rented: d.fleet.rented, total: d.fleet.total })}
          />
        </ul>
      </section>

      <section aria-labelledby="activity" className="space-y-3">
        <h2 id="activity" className={SECTION_TITLE}>
          {t("activity")}
        </h2>
        <ul className={GRID_6}>
          <Tile
            label={t("occupancyMonth")}
            value={percent(d.occupancyMonth)}
            hint={t("occupancyMonthHint")}
            href={can("BOOKINGS") ? "/admin/planning?days=31" : undefined}
          />
          <Tile
            label={t("occupancyWeek")}
            value={percent(d.occupancyWeek)}
            hint={t("occupancyWeekHint")}
            href={can("BOOKINGS") ? "/admin/planning" : undefined}
          />
          {can("PAYMENTS") && (
            <Tile
              label={t("revenueMonth")}
              value={formatCents(format, d.revenueMonthCents)}
              hint={t("revenueMonthHint", { count: d.invoicesMonth })}
              href="/admin/payments"
            />
          )}
          <Tile
            label={t("pendingDeposit")}
            value={d.pendingDeposit}
            hint={t("pendingDepositHint")}
            href={bookingsHref && "/admin/bookings?status=PENDING"}
            tone={d.pendingDeposit > 0 ? "warn" : "quiet"}
          />
          <Tile
            label={t("requests")}
            value={d.requests}
            hint={t("requestsHint")}
            href={bookingsHref && "/admin?tab=priority"}
            tone={d.requests > 0 ? "warn" : "quiet"}
          />
        </ul>
      </section>
    </div>
  );
}

const TABS = ["general", "today", "priority", "fleet"] as const;

/**
 * Three tabs, one question each: what happens today, what needs me now, how the business is
 * doing. Pick-ups and returns carry customer names: bookings staff only (otherwise "general").
 */
async function Tabs({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/admin">["searchParams"];
}) {
  const { can } = await getAdminAccess();
  await connection(); // "now" below must not be frozen at prerender
  const now = new Date();
  const bookings = can("BOOKINGS");
  const fleet = can("FLEET");
  const visible = TABS.filter((k) => (k === "fleet" ? fleet : bookings || k === "general"));
  const [t, query, toHandle, toWatch] = await Promise.all([
    getTranslations("Dashboard"),
    searchParams,
    bookings ? countPriorities(now) : Promise.resolve(0),
    fleet ? countFleetWatch(now) : Promise.resolve(0),
  ]);
  const tab = pickTab(query.tab, visible);
  return (
    <div className="space-y-8">
      <TabLinks
        tour="dashboard-tabs"
        label={t("title")}
        current={tab}
        tabs={visible.map((k) => ({
          key: k,
          label: t(`tabs.${k}`),
          href: k === "general" ? "/admin" : `/admin?tab=${k}`,
          count: k === "priority" ? toHandle : k === "fleet" ? toWatch : undefined,
        }))}
      />
      {tab === "today" && <AdminAgenda now={now} part="today" />}
      {tab === "priority" && <AdminAgenda now={now} part="priority" />}
      {tab === "fleet" && <FleetWatch now={now} />}
      {tab === "general" && (
        <div className="space-y-10">
          <Figures />
          {bookings && <AdminAgenda now={now} part="summary" />}
          <Maintenance limit={3} />
        </div>
      )}
    </div>
  );
}

async function Maintenance({ limit }: { limit?: number }) {
  const { can } = await getAdminAccess();
  if (!can("FLEET")) return null;
  await connection();
  return (
    <div className={limit === undefined ? "xl:sticky xl:top-20" : undefined}>
      <FleetMaintenance now={new Date()} limit={limit} />
    </div>
  );
}
