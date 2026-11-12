import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { AdminAgenda } from "@/components/admin/agenda";
import { Loading } from "@/components/loading";
import { requireAdmin } from "@/server/auth";
import { getAdminStats } from "@/server/users";

export default async function AdminPage() {
  const t = await getTranslations("Admin");
  return (
    <section className="space-y-6">
      <h1 className="text-2xl font-semibold">{t("dashboard")}</h1>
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
    { label: t("vehicles"), value: stats.vehicles },
    { label: t("bookings"), value: stats.upcomingBookings },
    { label: t("users"), value: stats.customers },
  ];
  return (
    <ul className="grid gap-4 sm:grid-cols-3">
      {cards.map((c) => (
        <li key={c.label} className="rounded border p-4">
          <p className="text-muted text-sm">{c.label}</p>
          <p className="text-3xl font-semibold">{c.value}</p>
        </li>
      ))}
    </ul>
  );
}
