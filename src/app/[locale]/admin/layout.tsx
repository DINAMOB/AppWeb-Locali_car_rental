import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { cookies } from "next/headers";
import { LeftBehindFlag } from "@/components/left-behind-flag";
import { Suspense, type ReactNode } from "react";
import { Loading } from "@/components/loading";
import { PageTracker } from "@/components/admin/page-tracker";
import { TourGuide } from "@/components/admin/tour-guide";
import { ConsoleAccount } from "@/components/admin/console-account";
import { ConsoleBreadcrumb, ConsoleNav } from "@/components/admin/console-nav";
import { CONSOLE_NAV_COOKIE } from "@/lib/console-nav";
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
  const [t, messages, tm, maintenance, groups, jar] = await Promise.all([
    getTranslations("Admin"),
    getMessages(),
    getTranslations("MaintenanceAdmin"),
    getMaintenance(),
    listAdminSectionGroups(),
    cookies(),
  ]);
  const folded = jar.get(CONSOLE_NAV_COOKIE)?.value === "folded";
  const {
    Admin,
    Appointments,
    Cars,
    Common,
    Discounts,
    FleetCare,
    LegalAdmin,
    Nav,
    StaffAlerts,
    Support,
    Tutorial,
  } = messages;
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
        Nav,
        StaffAlerts,
        Support,
        Tutorial,
      }}
    >
      {/* data-console: globals.css hides the public footer and tab bar and lets the row take
          the whole width, so the side menu docks to the left edge. */}
      <div data-console className="flex flex-col gap-6 md:flex-row md:gap-0">
        <ConsoleNav
          title={t("title")}
          groups={groups}
          initialFolded={folded}
          account={
            <Suspense fallback={null}>
              <ConsoleAccount />
            </Suspense>
          }
        />
        <PageTracker />
        <LeftBehindFlag name="console" />
        {/* Phones: room at the bottom for the tab bar (3.5rem). */}
        <div
          data-console-body
          className="min-w-0 flex-1 space-y-6 max-md:pb-[calc(5rem+env(safe-area-inset-bottom))] md:px-[clamp(1.5rem,3vw,2.5rem)] md:pt-7 md:pb-10"
        >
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
