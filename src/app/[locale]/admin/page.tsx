import { connection } from "next/server";
import { PAGE_TITLE } from "@/components/ui";
import { getFormatter, getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminAgenda } from "@/components/admin/agenda";
import { Loading } from "@/components/loading";
import { Link } from "@/i18n/navigation";
import { getAdminAccess, requireAdmin } from "@/server/auth";
import { getAdminStats } from "@/server/users";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("title") };
}

export default async function AdminPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-8">
      <header className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="space-y-1">
          <h1 className={PAGE_TITLE}>{t("dashboard")}</h1>
          <Suspense fallback={null}>
            <Today />
          </Suspense>
        </div>
        <Suspense fallback={null}>
          <Stats />
        </Suspense>
      </header>
      <Suspense fallback={<Loading />}>
        <Agenda />
      </Suspense>
    </section>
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

async function Agenda() {
  // Pick-ups and returns with customer names: bookings staff only.
  const { can } = await getAdminAccess();
  if (!can("BOOKINGS")) return null;
  await connection(); // "today" must not be frozen at prerender
  return <AdminAgenda now={new Date()} />;
}

/** The three counts, each opening its list: quiet next to the title, the day comes first. */
async function Stats() {
  await requireAdmin();
  const [t, stats, format] = await Promise.all([
    getTranslations("Admin.stats"),
    getAdminStats(),
    getFormatter(),
  ]);
  const cards = [
    { label: t("vehicles"), value: stats.vehicles, href: "/admin/vehicles" },
    { label: t("bookings"), value: stats.upcomingBookings, href: "/admin/bookings" },
    { label: t("users"), value: stats.customers, href: "/admin/users" },
  ];
  return (
    <ul className="flex flex-wrap gap-x-8 gap-y-3">
      {cards.map((c) => (
        <li key={c.label}>
          <Link href={c.href} className="group block">
            <span className="block text-3xl font-semibold tracking-tight tabular-nums">
              {format.number(c.value)}
            </span>
            <span className="text-link text-sm underline underline-offset-2 group-hover:no-underline">
              {c.label}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
