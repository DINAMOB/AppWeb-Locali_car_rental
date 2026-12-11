import { NextIntlClientProvider, useMessages, useTranslations } from "next-intl";
import { SectionNav } from "@/components/section-nav";

// Navigation only. Layouts render in parallel with pages, so each page calls requireUser().
export default function AccountLayout({ children }: LayoutProps<"/[locale]/account">) {
  const t = useTranslations("Account");
  const ts = useTranslations("Security");
  const { Nav, Auth, Common, Errors, Tabs, Account } = useMessages();
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-12">
      {/* One menu for the whole account, same entries in the same order on every page: pills docked
          at the bottom on a phone, a side list from md (owner request: the pages used to have three layouts). */}
      <div className="max-md:contents md:shrink-0">
        <SectionNav
          title={t("title")}
          items={[
            { href: "/account", label: t("dashboard") },
            { href: "/account/bookings", label: t("bookings") },
            { href: "/account/profile", label: t("profile") },
            { href: "/account/documents", label: t("documents") },
            { href: "/account/security", label: ts("navLabel") },
          ]}
        />
      </div>
      {/* Account forms need "Account"; kept out of the root layout so public pages do not ship
          it. A nested provider replaces the parent messages, hence the root namespaces again. */}
      <NextIntlClientProvider messages={{ Nav, Auth, Common, Errors, Tabs, Account }}>
        {/* Phones: room for the menu docked above the tab bar. */}
        <div className="min-w-0 flex-1 max-md:pb-16">{children}</div>
      </NextIntlClientProvider>
    </div>
  );
}
