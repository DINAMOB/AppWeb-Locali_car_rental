import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { Loading } from "@/components/loading";
import { SectionNav } from "@/components/section-nav";
import { Link } from "@/i18n/navigation";
import { getAdminAccess } from "@/server/auth";
import { getMaintenance } from "@/server/site-settings";

// The guard here only hides the admin navigation from non-admins. It does NOT protect
// the pages: Next renders layouts and pages in parallel, so each page calls requireAdmin().
export default function AdminLayout({ children }: LayoutProps<"/[locale]/admin">) {
  return (
    <Suspense fallback={<Loading />}>
      <AdminShell>{children}</AdminShell>
    </Suspense>
  );
}

async function AdminShell({ children }: { children: ReactNode }) {
  const { can, owner } = await getAdminAccess();
  const [t, tantai, taudit, tplanning, tdiscounts, messages, thelp, tm, maintenance] =
    await Promise.all([
      getTranslations("Admin"),
      getTranslations("Antai"),
      getTranslations("Audit"),
      getTranslations("Planning"),
      getTranslations("Discounts"),
      getMessages(),
      getTranslations("Help"),
      getTranslations("MaintenanceAdmin"),
      getMaintenance(),
    ]);
  const { Admin, Appointments, Cars, Common, Discounts, FleetCare, LegalAdmin } = messages;
  return (
    <div className="flex flex-col gap-8 md:flex-row">
      <SectionNav
        title={t("title")}
        // Only the areas this staff member was granted (the pages check it again).
        items={[
          { href: "/admin", label: t("dashboard") },
          can("FLEET") && { href: "/admin/vehicles", label: t("vehicles") },
          can("BOOKINGS") && { href: "/admin/bookings", label: t("bookings") },
          can("BOOKINGS") && { href: "/admin/planning", label: tplanning("title") },
          can("MARKETING") && { href: "/admin/discounts", label: tdiscounts("title") },
          { href: "/admin/users", label: t("users") },
          can("CUSTOMERS") && { href: "/admin/verifications", label: t("verifications") },
          can("CUSTOMERS") && { href: "/admin/drivers", label: tantai("title") },
          can("PAYMENTS") && { href: "/admin/payments", label: t("payments") },
          can("LEGAL") && { href: "/admin/legal", label: LegalAdmin.nav },
          can("AUDIT") && { href: "/admin/audit", label: taudit("title") },
          owner && { href: "/admin/maintenance", label: tm("nav") },
          { href: "/admin/help", label: thelp("navLabel") },
        ].filter((item) => item !== false)}
      />
      {/* Back office Client Components (forms, action buttons) need these namespaces; kept out
          of the root layout so public pages do not ship admin texts. A nested provider replaces
          the parent messages, hence FleetCare and Common again. */}
      <NextIntlClientProvider
        messages={{ Admin, Appointments, Cars, Common, Discounts, FleetCare, LegalAdmin }}
      >
        <div className="min-w-0 flex-1 space-y-6">
          {/* Staff must not forget that customers cannot reach the site. */}
          {maintenance.on && (
            <p
              role="status"
              className="border-danger bg-surface rounded-card border-l-4 p-3 font-medium"
            >
              {tm("banner")}{" "}
              {owner && (
                <Link href="/admin/maintenance" className="text-link underline">
                  {tm("bannerLink")}
                </Link>
              )}
            </p>
          )}
          <div>{children}</div>
        </div>
      </NextIntlClientProvider>
    </div>
  );
}
