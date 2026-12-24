import { NextIntlClientProvider, useMessages, useTranslations } from "next-intl";
import { Suspense } from "react";
import { AccountTabLinks, AccountTabs } from "@/components/account-tabs";
import { SignOutButton } from "@/components/sign-out-button";
import { ACCOUNT_TAB } from "@/components/ui";

// Navigation only. Layouts render in parallel with pages, so each page calls requireUser().
export default function AccountLayout({ children }: LayoutProps<"/[locale]/account">) {
  const t = useTranslations("Account");
  const ts = useTranslations("Security");
  const tn = useTranslations("Nav");
  const { Nav, Auth, Common, Errors, Tabs, Account, FleetCare } = useMessages();
  const items = [
    { href: "/account", label: t("bookings") },
    { href: "/account/documents", label: t("documents") },
    { href: "/account/profile", label: t("profile") },
    { href: "/account/security", label: ts("navLabel") },
  ];
  return (
    <div className="relative">
      {/* One menu for the whole account, the same on every page: tabs from md, beside the page's
          title when there is room (AccountPageHead leaves it). Phones: the list at the foot of
          the account home (account/page.tsx), and a back arrow on the other pages. */}
      <nav
        aria-label={t("title")}
        className="mb-8 border-b max-md:hidden xl:absolute xl:top-1 xl:right-0 xl:mb-0 xl:border-b-0 print:hidden"
      >
        <ul className="flex">
          <Suspense fallback={<AccountTabLinks items={items} />}>
            <AccountTabs items={items} />
          </Suspense>
          <li>
            <SignOutButton label={tn("signOut")} className={`${ACCOUNT_TAB} cursor-pointer`} />
          </li>
        </ul>
      </nav>
      {/* Account forms need "Account"; kept out of the root layout so public pages do not ship
          it. A nested provider replaces the parent messages, hence the root namespaces again. */}
      <NextIntlClientProvider
        // Of the vehicle file, only what signs a condition report (ReportSignForm).
        messages={{
          Nav,
          Auth,
          Common,
          Errors,
          Tabs,
          Account,
          FleetCare: { signature: FleetCare.signature },
        }}
      >
        {children}
      </NextIntlClientProvider>
    </div>
  );
}
