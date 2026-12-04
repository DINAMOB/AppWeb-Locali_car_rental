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
import { BUTTON_SECONDARY, PAGE_TITLE, SECTION_TITLE } from "@/components/ui";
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
          <h1 className={`${PAGE_TITLE} sm:text-4xl`}>{t("title")}</h1>
          <Suspense fallback={null}>
            <Today />
          </Suspense>
        </div>
        <Suspense fallback={null}>
          <HeaderActions />
        </Suspense>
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

/** The two daily moves, top right like an app dashboard: open the planning, book a car. */
async function HeaderActions() {
  const { can } = await getAdminAccess();
  if (!can("BOOKINGS")) return null;
  const t = await getTranslations("Dashboard");
  return (
    // Phones already have both in the bottom bar and the "+" button.
    <div className="flex flex-wrap gap-2 max-md:hidden">
      <Link href="/admin/planning" className={`${BUTTON_SECONDARY} shadow-card min-h-11`}>
        <TileIcon d={ICONS.calendar} className="size-5" />
        {t("openPlanning")}
      </Link>
      <Link
        href="/admin/bookings/new"
        className="bg-selected text-selected-foreground rounded-control shadow-card hover:bg-selected/90 inline-flex min-h-11 items-center gap-2 px-5 text-sm font-semibold transition-colors"
      >
        <span aria-hidden="true" className="text-lg leading-none">
          +
        </span>
        {t("newBooking")}
      </Link>
    </div>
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

/*
 * Tone of a figure: its round icon badge, the tint washing in from the card's corner and its
 * gauge. Good news in orange, cars out in ink, what needs action in red, the rest neutral.
 */
type Tone = "good" | "busy" | "warn" | "quiet";
const TONE: Record<Tone, { tint: string; badge: string; bar: string }> = {
  good: { tint: "from-primary/20", badge: "bg-primary text-primary-foreground", bar: "bg-primary" },
  busy: {
    tint: "from-foreground/10",
    badge: "bg-selected text-selected-foreground",
    bar: "bg-selected",
  },
  warn: { tint: "from-danger/12", badge: "bg-danger text-danger-foreground", bar: "bg-danger" },
  quiet: { tint: "from-surface", badge: "bg-surface text-foreground border", bar: "bg-field" },
};

/**
 * One figure, as an app dashboard card: icon badge, big number, what it counts, an optional
 * gauge (percentages) and a hint. The whole card opens the page it counts ("Détail ›").
 */
function Tile({
  label,
  value,
  hint,
  href,
  detail,
  icon,
  gauge,
  tone = "quiet",
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  href?: string;
  /** "Détail" corner link text, shown when the card opens a page. */
  detail: string;
  icon: string;
  /** 0 to 100: draws a bar under the figure. */
  gauge?: number;
  tone?: Tone;
}) {
  const t = TONE[tone];
  const body = (
    <>
      <span className={`flex items-center gap-3 ${href ? "pr-14" : ""}`}>
        <span
          aria-hidden="true"
          className={`grid size-12 shrink-0 place-items-center rounded-full ${t.badge}`}
        >
          <TileIcon d={icon} className="size-6" />
        </span>
        <span className="min-w-0">
          <span className="block text-3xl leading-tight font-bold tracking-tight whitespace-nowrap tabular-nums">
            {value}
          </span>
          <span className="block text-sm font-medium">{label}</span>
        </span>
      </span>
      {gauge !== undefined && (
        <span aria-hidden="true" className="bg-line mt-4 block h-1.5 overflow-hidden rounded-full">
          <span
            className={`block h-full rounded-full ${t.bar}`}
            style={{ width: `${Math.max(0, Math.min(100, gauge))}%` }}
          />
        </span>
      )}
      {hint && <span className="text-muted mt-3 block text-sm">{hint}</span>}
      {href && (
        <span className="text-muted group-hover:text-foreground absolute top-4 right-4 text-xs font-medium transition-colors">
          {detail} <span aria-hidden="true">›</span>
        </span>
      )}
    </>
  );
  const box = `bg-background ${t.tint} to-background rounded-card shadow-card relative block h-full border bg-linear-to-br from-0% to-60% p-5`;
  return (
    <li>
      {href ? (
        <Link
          href={href}
          className={`${box} group hover:shadow-raised transition-[box-shadow,translate] hover:-translate-y-0.5`}
        >
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

// A last card alone on its row (or with one other on three columns) stretches to close the gap.
const GRID =
  "grid gap-4 sm:grid-cols-2 xl:grid-cols-3 sm:max-xl:[&>li:nth-child(odd):last-child]:col-span-2 xl:[&>li:nth-child(3n+2):last-child]:col-span-2";

/** Line icons of the figures (24 px grid, stroke = currentColor). */
const ICONS = {
  available: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12.5l2.5 2.5L16 9.5",
  rented: "M5 17h14v-5l-2-5H7l-2 5zM5 12h14M7.5 17v2M16.5 17v2M8 14.5h.01M16 14.5h.01",
  garage: "M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z",
  stopped: "M12 4 2.5 20h19zM12 10v4M12 17h.01",
  gauge: "M4 18a8 8 0 1 1 16 0M12 18l4-5",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  week: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 15h8",
  revenue: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  deposit: "M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6zM12 9v4M12 16h.01",
  requests: "M4 13h4l1.5 2.5h5L16 13h4M4 13l2-8h12l2 8v6H4z",
};

function TileIcon({ d, className }: { d: string; className: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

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
  const occupancyNow = d.fleet.total ? Math.round((d.fleet.rented / d.fleet.total) * 100) : 0;

  return (
    <div className="space-y-8">
      <section aria-labelledby="fleet-now" className="space-y-3">
        <h2 id="fleet-now" className={SECTION_TITLE}>
          {t("fleetNow", { total: d.fleet.total })}
        </h2>
        <ul className={GRID}>
          <Tile
            detail={t("detail")}
            label={t("available")}
            icon={ICONS.available}
            // Every figure opens the list it counts, already filtered.
            value={d.fleet.available}
            hint={t("availableHint")}
            href={fleet && "/admin/vehicles?state=available"}
            tone="good"
          />
          <Tile
            detail={t("detail")}
            label={t("rented")}
            icon={ICONS.rented}
            value={d.fleet.rented}
            hint={d.overdue > 0 ? t("overdue", { count: d.overdue }) : t("rentedHint")}
            href={fleet && "/admin/vehicles?state=rented"}
            tone={d.overdue > 0 ? "warn" : "busy"}
          />
          <Tile
            detail={t("detail")}
            label={t("atGarage")}
            icon={ICONS.garage}
            value={d.fleet.atGarage}
            hint={t("atGarageHint")}
            href={fleet && "/admin/vehicles?state=atGarage"}
          />
          <Tile
            detail={t("detail")}
            label={t("stopped")}
            icon={ICONS.stopped}
            value={d.fleet.stopped}
            hint={t("stoppedHint")}
            href={fleet && "/admin/vehicles?state=outOfService"}
            tone={d.fleet.stopped > 0 ? "warn" : "quiet"}
          />
          <Tile
            detail={t("detail")}
            label={t("occupancyNow")}
            icon={ICONS.gauge}
            gauge={occupancyNow}
            tone="busy"
            value={percent(occupancyNow)}
            hint={t("occupancyNowHint", { rented: d.fleet.rented, total: d.fleet.total })}
          />
        </ul>
      </section>

      <section aria-labelledby="activity" className="space-y-3">
        <h2 id="activity" className={SECTION_TITLE}>
          {t("activity")}
        </h2>
        <ul className={GRID}>
          <Tile
            detail={t("detail")}
            label={t("occupancyMonth")}
            icon={ICONS.calendar}
            gauge={d.occupancyMonth}
            tone="good"
            value={percent(d.occupancyMonth)}
            hint={t("occupancyMonthHint")}
            href={can("BOOKINGS") ? "/admin/planning?days=31" : undefined}
          />
          <Tile
            detail={t("detail")}
            label={t("occupancyWeek")}
            icon={ICONS.week}
            gauge={d.occupancyWeek}
            tone="good"
            value={percent(d.occupancyWeek)}
            hint={t("occupancyWeekHint")}
            href={can("BOOKINGS") ? "/admin/planning" : undefined}
          />
          {can("PAYMENTS") && (
            <Tile
              detail={t("detail")}
              label={t("revenueMonth")}
              icon={ICONS.revenue}
              tone="good"
              value={formatCents(format, d.revenueMonthCents)}
              hint={t("revenueMonthHint", { count: d.invoicesMonth })}
              href="/admin/payments"
            />
          )}
          <Tile
            detail={t("detail")}
            label={t("pendingDeposit")}
            icon={ICONS.deposit}
            value={d.pendingDeposit}
            hint={t("pendingDepositHint")}
            href={bookingsHref && "/admin/bookings?status=PENDING"}
            tone={d.pendingDeposit > 0 ? "warn" : "quiet"}
          />
          <Tile
            detail={t("detail")}
            label={t("requests")}
            icon={ICONS.requests}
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
        look="pills"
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
