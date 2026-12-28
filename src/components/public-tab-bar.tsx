import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { Suspense } from "react";
import { listAdminSectionGroups } from "@/server/admin-nav";
import { getSession, staffConsoleOpen } from "@/server/auth";
import { isAdmin } from "@/server/roles";
import { ConsoleAccount } from "./admin/console-account";
import { ConsoleTabs } from "./admin/console-tabs";
import { MobileTabBar } from "./mobile-tab-bar";

/**
 * The bottom bar of the site on phones: the customers' one or, for the team, the back office one
 * (D70: never two menus). Reads the session: wrap it in <Suspense>.
 */
export async function PublicTabBar() {
  const session = await getSession();
  // Back office closed to them for now (two-step verification to set up, no VPN): asking for its
  // menu would redirect, from the very page where they set it up.
  if (!(await staffConsoleOpen(session))) {
    return <MobileTabBar staff={!!session && isAdmin(session.user)} />;
  }
  const [groups, { Admin, Common, Nav, StaffAlerts }] = await Promise.all([
    listAdminSectionGroups(),
    getMessages(),
  ]);
  const { title, menu, menuClose, newBooking, vehicles, bookings, tasks, viewHome, tabBar } = Admin;
  return (
    // Only the texts of the bar: the site does not ship the rest of the back office.
    <NextIntlClientProvider
      messages={{
        Admin: { menu, menuClose, newBooking, vehicles, bookings, tasks, viewHome, tabBar },
        Common,
        Nav,
        StaffAlerts,
      }}
    >
      <ConsoleTabs
        onSite
        title={title}
        groups={groups}
        account={
          <Suspense fallback={null}>
            <ConsoleAccount />
          </Suspense>
        }
      />
    </NextIntlClientProvider>
  );
}
