import { NextIntlClientProvider, useMessages, useTranslations } from "next-intl";
import { SectionNav } from "@/components/section-nav";

// Navigation only. Layouts render in parallel with pages, so each page calls requireUser().
export default function AccountLayout({ children }: LayoutProps<"/[locale]/account">) {
  const t = useTranslations("Account");
  const ts = useTranslations("Security");
  const th = useTranslations("Help");
  const { Nav, Auth, Common, Errors, Tabs, Account } = useMessages();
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
          { href: "/help", label: th("navLabel") },
        ]}
      />
      {/* Account forms need "Account"; kept out of the root layout so public pages do not ship
          it. A nested provider replaces the parent messages, hence the root namespaces again. */}
      <NextIntlClientProvider messages={{ Nav, Auth, Common, Errors, Tabs, Account }}>
        <div className="min-w-0 flex-1">{children}</div>
      </NextIntlClientProvider>
    </div>
  );
}
