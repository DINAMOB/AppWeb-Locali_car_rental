import { useTranslations } from "next-intl";
import { SectionNav } from "@/components/section-nav";

// Navigation only. Layouts render in parallel with pages, so each page calls requireUser().
export default function AccountLayout({ children }: LayoutProps<"/[locale]/account">) {
  const t = useTranslations("Account");
  const ts = useTranslations("Security");
  return (
    <div className="flex flex-col gap-8 md:flex-row">
      <SectionNav
        title={t("title")}
        items={[
          { href: "/account", label: t("dashboard") },
          { href: "/account/bookings", label: t("bookings") },
          { href: "/account/documents", label: t("documents") },
          { href: "/account/profile", label: t("profile") },
          { href: "/account/security", label: ts("navLabel") },
        ]}
      />
      <div className="flex-1">{children}</div>
    </div>
  );
}
