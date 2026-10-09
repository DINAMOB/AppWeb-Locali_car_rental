import { getTranslations } from "next-intl/server";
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
  const t = await getTranslations("Admin");
  return (
    <div className="flex flex-col gap-8 md:flex-row">
      <SectionNav
        title={t("title")}
        items={[
          { href: "/admin", label: t("dashboard") },
          { href: "/admin/vehicles", label: t("vehicles") },
          { href: "/admin/bookings", label: t("bookings") },
          { href: "/admin/users", label: t("users") },
          { href: "/admin/verifications", label: t("verifications") },
          { href: "/admin/payments", label: t("payments") },
        ]}
      />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
