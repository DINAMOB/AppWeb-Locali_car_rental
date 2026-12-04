import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { Loading } from "@/components/loading";
import { PageTracker } from "@/components/admin/page-tracker";
import { TourGuide } from "@/components/admin/tour-guide";
import { ConsoleBreadcrumb, ConsoleNav } from "@/components/admin/console-nav";
import { listAdminSectionGroups } from "@/server/admin-nav";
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
  const [t, messages, tm, maintenance, groups] = await Promise.all([
    getTranslations("Admin"),
    getMessages(),
    getTranslations("MaintenanceAdmin"),
    getMaintenance(),
    listAdminSectionGroups(),
  ]);
  const { Admin, Appointments, Cars, Common, Discounts, FleetCare, LegalAdmin, Support, Tutorial } =
    messages;
  return (
    // Back office Client Components (menu, forms, action buttons) need these namespaces; kept
    // out of the root layout so public pages do not ship admin texts. A nested provider replaces
    // the parent messages, hence FleetCare and Common again.
    <NextIntlClientProvider
      messages={{
        Admin,
        Appointments,
        Cars,
        Common,
        Discounts,
        FleetCare,
        LegalAdmin,
        Support,
        Tutorial,
      }}
    >
      {/* data-console: globals.css hides the public footer and tab bar and widens the page. */}
      <div data-console className="flex flex-col gap-3 md:flex-row md:gap-8">
        <ConsoleNav title={t("title")} groups={groups} />
        <PageTracker />
        <div className="min-w-0 flex-1 space-y-4 md:space-y-6">
          <ConsoleBreadcrumb title={t("title")} groups={groups} />
          {/* Staff must not forget that customers cannot reach the site. */}
          {maintenance.on && (
            <p
              role="status"
              className="border-danger bg-surface rounded-card border-l-4 p-3 font-medium"
            >
              {tm("banner")}
            </p>
          )}
          <div>{children}</div>
          {/* Guided tour in progress, if any (sessionStorage): reads the URL, hence Suspense. */}
          <Suspense fallback={null}>
            <TourGuide />
          </Suspense>
        </div>
      </div>
    </NextIntlClientProvider>
  );
}
