import { connection } from "next/server";
import { getFormatter, getLocale, getTranslations } from "next-intl/server";
import Form from "next/form";
import { Suspense, type ReactNode } from "react";
import { AdminAgenda, countPriorities } from "@/components/admin/agenda";
import { countFleetWatch, FleetMaintenance, FleetWatch } from "@/components/admin/fleet-watch";
import { pickTab, TabLinks } from "@/components/tab-links";
import { Loading } from "@/components/loading";
import { ConsolePageHead } from "@/components/admin/console-panel";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_PRIMARY, SECTION_TITLE } from "@/components/ui";
import { getPathname, Link } from "@/i18n/navigation";
import { formatCents } from "@/lib/money";
import { getAdminAccess } from "@/server/auth";
import { getRentalDashboard } from "@/server/dashboard";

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
    <section className="md:space-y-6">
      <ConsolePageHead
        title={t("title")}
        actions={
          <Suspense fallback={null}>
            <HeaderActions />
          </Suspense>
        }
      >
        <Suspense fallback={null}>
          <Today />
        </Suspense>
      </ConsolePageHead>
      <Suspense fallback={<Loading />}>
        <Tabs searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

/** Find a rental, book a car: from the top of the day's screen. Phones: the search opens. */
async function HeaderActions() {
  const { can } = await getAdminAccess();
  if (!can("BOOKINGS")) return null;
  const [t, locale] = await Promise.all([getTranslations("Dashboard"), getLocale()]);
  const list = getPathname({ href: "/admin/bookings", locale });
  return (
    <>
      <Form action={list} role="search" className="relative max-md:hidden">
        <LineIcon
          name="search"
          className="text-muted pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2"
        />
        <input
          type="search"
          name="q"
          maxLength={100}
          aria-label={t("search")}
          placeholder={t("search")}
          className="rounded-control border-field bg-field-background min-h-12 w-72 border pr-3 pl-11 text-[0.9375rem]"
        />
      </Form>
      <Link
        href="/admin/bookings"
        aria-label={t("search")}
        className="rounded-control -mr-2 grid size-11 place-items-center md:hidden"
      >
        <LineIcon name="search" />
      </Link>
      <Link href="/admin/bookings/new" className={`${BUTTON_PRIMARY} max-md:hidden`}>
        <LineIcon name="plus" className="size-5" />
        {t("newBooking")}
      </Link>
    </>
  );
}

async function Today() {
  await connection(); // "today" must not be frozen at prerender
  const format = await getFormatter();
  return (
    <p className="text-muted text-sm first-letter:uppercase md:text-[0.9375rem]">
      {format.dateTime(new Date(), {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      })}
    </p>
  );
}

/*
 * Colour codes of the back office (D42): green free, blue busy, amber waiting, red to act on now.
 * Each figure carries its tone in a round icon badge (a dot on phones, like the state badges of
 * the fleet) and its gauge; the words always say the state, the colour only ranks it. No tint in
 * the card corner (owner request 2026-12-11: the coloured discs did not match the other screens).
 */
type Tone = "good" | "busy" | "wait" | "warn" | "quiet";
const TONE: Record<Tone, { badge: string; bar: string }> = {
  good: { badge: "bg-success text-success-foreground", bar: "bg-success" },
  busy: { badge: "bg-info text-info-foreground", bar: "bg-info" },
  wait: { badge: "bg-warning text-warning-foreground", bar: "bg-warning" },
  warn: { badge: "bg-danger text-danger-foreground", bar: "bg-danger" },
  quiet: { badge: "bg-surface text-foreground border", bar: "bg-selected" },
};

/**
 * One figure, as an app dashboard card: icon badge, big number, what it counts, a gauge for the
 * rates and a hint; the whole card opens its page ("Détail ›"). Phones: three compact cards a
 * row, no badge and no hint (except an alert), so the fleet fits on the first screen.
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
  /** "Détail" corner text, shown when the card opens a page. */
  detail: string;
  icon: string;
  /** 0 to 100: draws a bar under the figure. */
  gauge?: number;
  tone?: Tone;
}) {
  const c = TONE[tone];
  const body = (
    <>
      <span className="relative block">
        <span
          aria-hidden="true"
          className={`mb-3 grid size-11 place-items-center rounded-full max-sm:hidden ${c.badge}`}
        >
          <TileIcon d={icon} className="size-5" />
        </span>
        <span className="block text-xl leading-tight font-bold tracking-tight whitespace-nowrap tabular-nums min-[25rem]:text-2xl sm:text-3xl">
          {value}
        </span>
        <span className="flex items-center gap-1.5 text-sm leading-snug font-medium sm:text-sm">
          {/* Phones: the tone as a dot before the words (the icon badge is hidden there). */}
          {tone !== "quiet" && (
            <span
              aria-hidden="true"
              className={`size-2 shrink-0 rounded-full sm:hidden ${c.bar}`}
            />
          )}
          {label}
        </span>
        {gauge !== undefined && (
          <span
            aria-hidden="true"
            className="bg-line mt-2 block h-1.5 overflow-hidden rounded-full sm:mt-3"
          >
            <span
              className={`block h-full rounded-full ${c.bar}`}
              style={{ width: `${Math.max(0, Math.min(100, gauge))}%` }}
            />
          </span>
        )}
        {hint && (
          <span
            className={`text-muted mt-1 block text-sm sm:mt-2 ${tone === "warn" ? "max-sm:line-clamp-2" : "max-sm:hidden"}`}
          >
            {hint}
          </span>
        )}
      </span>
      {href && (
        <span className="text-muted group-hover:text-foreground absolute top-4 right-4 text-sm font-medium transition-colors max-sm:hidden">
          {detail} <span aria-hidden="true">›</span>
        </span>
      )}
    </>
  );
  const box =
    "bg-background rounded-card shadow-card relative block h-full overflow-hidden border p-2.5 sm:p-5";
  return (
    <li>
      {href ? (
        <Link
          href={href}
          className={`${box} group hover:shadow-raised transition-[box-shadow,translate] motion-safe:hover:-translate-y-0.5`}
        >
          {body}
        </Link>
      ) : (
        <div className={box}>{body}</div>
      )}
    </li>
  );
}

const GRID = "grid grid-cols-3 gap-2 sm:gap-4 xl:grid-cols-5";

/** Line icons of the figures (24 px grid, stroke = currentColor). */
const ICONS = {
  available: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8 12.5l2.5 2.5L16 9.5",
  rented: "M5 17h14v-5l-2-5H7l-2 5zM5 12h14M7.5 17v2M16.5 17v2M8 14.5h.01M16 14.5h.01",
  garage: "M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17v3h3l5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z",
  stopped: "M12 4 2.5 20h19zM12 10v4M12 17h.01",
  // Half dial drawn on y 8-16: centred in its round badge (owner).
  gauge: "M4 16a8 8 0 1 1 16 0M12 16l4-5",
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
    <div className="space-y-5 md:space-y-8">
      <section aria-labelledby="fleet-now" className="space-y-2 md:space-y-3">
        <h2 id="fleet-now" className={SECTION_TITLE}>
          {t("fleetNow", { total: d.fleet.total })}
        </h2>
        <ul className={GRID}>
          <Tile
            detail={t("detail")}
            icon={ICONS.available}
            label={t("available")}
            // Every figure opens the list it counts, already filtered.
            value={d.fleet.available}
            hint={t("availableHint")}
            href={fleet && "/admin/vehicles?state=available"}
            tone="good"
          />
          <Tile
            detail={t("detail")}
            icon={ICONS.rented}
            label={t("rented")}
            value={d.fleet.rented}
            hint={d.overdue > 0 ? t("overdue", { count: d.overdue }) : t("rentedHint")}
            href={fleet && "/admin/vehicles?state=rented"}
            tone={d.overdue > 0 ? "warn" : "busy"}
          />
          <Tile
            detail={t("detail")}
            icon={ICONS.garage}
            label={t("atGarage")}
            value={d.fleet.atGarage}
            hint={t("atGarageHint")}
            href={fleet && "/admin/vehicles?state=atGarage"}
          />
          <Tile
            detail={t("detail")}
            icon={ICONS.stopped}
            label={t("stopped")}
            value={d.fleet.stopped}
            hint={t("stoppedHint")}
            href={fleet && "/admin/vehicles?state=stopped"}
            tone={d.fleet.stopped > 0 ? "warn" : "quiet"}
          />
          <Tile
            detail={t("detail")}
            icon={ICONS.gauge}
            label={t("occupancyNow")}
            gauge={occupancyNow}
            tone="busy"
            value={percent(occupancyNow)}
            hint={t("occupancyNowHint", { rented: d.fleet.rented, total: d.fleet.total })}
          />
        </ul>
      </section>

      <section aria-labelledby="activity" className="space-y-2 md:space-y-3">
        <h2 id="activity" className={SECTION_TITLE}>
          {t("activity")}
        </h2>
        <ul className={GRID}>
          <Tile
            detail={t("detail")}
            icon={ICONS.calendar}
            label={t("occupancyMonth")}
            gauge={d.occupancyMonth}
            tone="busy"
            value={percent(d.occupancyMonth)}
            hint={t("occupancyMonthHint")}
            href={can("BOOKINGS") ? "/admin/planning?days=31" : undefined}
          />
          <Tile
            detail={t("detail")}
            icon={ICONS.week}
            label={t("occupancyWeek")}
            gauge={d.occupancyWeek}
            tone="busy"
            value={percent(d.occupancyWeek)}
            hint={t("occupancyWeekHint")}
            href={can("BOOKINGS") ? "/admin/planning" : undefined}
          />
          {can("PAYMENTS") && (
            <Tile
              detail={t("detail")}
              icon={ICONS.revenue}
              label={t("revenueMonth")}
              value={formatCents(format, d.revenueMonthCents)}
              hint={t("revenueMonthHint", { count: d.invoicesMonth })}
              href="/admin/payments"
            />
          )}
          <Tile
            detail={t("detail")}
            icon={ICONS.deposit}
            label={t("pendingConfirmation")}
            value={d.pendingConfirmation}
            hint={t("pendingConfirmationHint")}
            href={bookingsHref && "/admin/bookings?status=PENDING"}
            tone={d.pendingConfirmation > 0 ? "wait" : "quiet"}
          />
          <Tile
            detail={t("detail")}
            icon={ICONS.requests}
            label={t("requests")}
            value={d.requests}
            hint={t("requestsHint")}
            href={bookingsHref && "/admin?tab=priority"}
            tone={d.requests > 0 ? "wait" : "quiet"}
          />
        </ul>
      </section>
    </div>
  );
}

const TABS = ["today", "priority", "general", "fleet"] as const;

/**
 * One question a tab: what happens today (first: the counter works from it), what needs me now,
 * how the business is doing, which cars need care. Pick-ups and returns carry customer names: bookings staff only (otherwise "general").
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
    <div className="space-y-4 md:space-y-5">
      <TabLinks
        tour="dashboard-tabs"
        label={t("title")}
        current={tab}
        tabs={visible.map((k) => ({
          key: k,
          label: t(`tabs.${k}`),
          href: `/admin?tab=${k}`,
          count: k === "priority" ? toHandle : k === "fleet" ? toWatch : undefined,
          alert: k === "priority",
        }))}
      />
      {tab === "today" && <AdminAgenda now={now} part="today" />}
      {tab === "priority" && <AdminAgenda now={now} part="priority" />}
      {tab === "fleet" && <FleetWatch now={now} />}
      {tab === "general" && (
        <div className="space-y-6 md:space-y-10">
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
