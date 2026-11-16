import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { Loading } from "@/components/loading";
import { SectionNav } from "@/components/section-nav";
import { requireAdmin } from "@/server/auth";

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
  await requireAdmin();
  const [t, tantai, taudit, tplanning, tdiscounts, messages, thelp] = await Promise.all([
    getTranslations("Admin"),
    getTranslations("Antai"),
    getTranslations("Audit"),
    getTranslations("Planning"),
    getTranslations("Discounts"),
    getMessages(),
    getTranslations("Help"),
  ]);
  const { Admin, Appointments, Cars, Common, Discounts, FleetCare } = messages;
  return (
    <div className="flex flex-col gap-8 md:flex-row">
      <SectionNav
        title={t("title")}
        items={[
          { href: "/admin", label: t("dashboard") },
          { href: "/admin/vehicles", label: t("vehicles") },
          { href: "/admin/bookings", label: t("bookings") },
          { href: "/admin/planning", label: tplanning("title") },
          { href: "/admin/discounts", label: tdiscounts("title") },
          { href: "/admin/users", label: t("users") },
          { href: "/admin/verifications", label: t("verifications") },
          { href: "/admin/drivers", label: tantai("title") },
          { href: "/admin/payments", label: t("payments") },
          { href: "/admin/audit", label: taudit("title") },
          { href: "/admin/help", label: thelp("navLabel") },
        ]}
      />
      {/* Back office Client Components (forms, action buttons) need these namespaces; kept out
          of the root layout so public pages do not ship admin texts. A nested provider replaces
          the parent messages, hence FleetCare and Common again. */}
      <NextIntlClientProvider
        messages={{ Admin, Appointments, Cars, Common, Discounts, FleetCare }}
      >
        <div className="min-w-0 flex-1">{children}</div>
      </NextIntlClientProvider>
    </div>
  );
}
