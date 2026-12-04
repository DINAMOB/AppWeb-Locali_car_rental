import { NextIntlClientProvider, useMessages, useTranslations } from "next-intl";
import { SectionNav } from "@/components/section-nav";

// Navigation only. Layouts render in parallel with pages, so each page calls requireUser().
export default function AccountLayout({ children }: LayoutProps<"/[locale]/account">) {
  const t = useTranslations("Account");
  const { Nav, Auth, Common, Errors, Tabs, Account } = useMessages();
  return (
    <div className="flex flex-col gap-6 md:flex-row md:gap-12">
      {/* data-account-nav: hidden on the "My details" pages, which have their own tabs. */}
      <div data-account-nav className="md:shrink-0">
        <SectionNav
          title={t("title")}
          items={[
            { href: "/account", label: t("dashboard") },
            { href: "/account/bookings", label: t("bookings") },
            // Profile, security and documents are about the person: in the header's profile menu.
          ]}
        />
      </div>
      {/* Account forms need "Account"; kept out of the root layout so public pages do not ship
          it. A nested provider replaces the parent messages, hence the root namespaces again. */}
      <NextIntlClientProvider messages={{ Nav, Auth, Common, Errors, Tabs, Account }}>
        <div className="min-w-0 flex-1">{children}</div>
      </NextIntlClientProvider>
    </div>
  );
}
