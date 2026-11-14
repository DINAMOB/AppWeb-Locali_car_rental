import { connection } from "next/server";
import { PAGE_TITLE } from "@/components/ui";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminAgenda } from "@/components/admin/agenda";
import { Loading } from "@/components/loading";
import { Link } from "@/i18n/navigation";
import { requireAdmin } from "@/server/auth";
import { getAdminStats } from "@/server/users";

export async function generateMetadata() {
  const t = await getTranslations("Admin");
  return { title: t("title") };
}

export default async function AdminPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-6">
      <h1 className={PAGE_TITLE}>{t("dashboard")}</h1>
      <Suspense fallback={<Loading />}>
        <Stats />
        <Agenda />
      </Suspense>
    </section>
  );
}

async function Agenda() {
  await requireAdmin();
  await connection(); // "today" must not be frozen at prerender
  return <AdminAgenda now={new Date()} />;
}

async function Stats() {
  await requireAdmin();
  const [t, stats] = await Promise.all([getTranslations("Admin.stats"), getAdminStats()]);
  const cards = [
    { label: t("vehicles"), value: stats.vehicles, href: "/admin/vehicles" },
    { label: t("bookings"), value: stats.upcomingBookings, href: "/admin/bookings" },
    { label: t("users"), value: stats.customers, href: "/admin/users" },
  ];
  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {cards.map((c) => (
        <li key={c.label}>
          {/* Each figure opens its list. */}
          <Link
            href={c.href}
            className="rounded-card hover:border-accent hover:shadow-card block border p-4 transition"
          >
            <p className="text-muted text-sm">{c.label}</p>
            <p className="text-4xl font-semibold tracking-tight tabular-nums">{c.value}</p>
          </Link>
        </li>
      ))}
    </ul>
  );
}
