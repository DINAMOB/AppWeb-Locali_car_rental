import { getSession } from "@/server/auth";
import { isAdmin } from "@/server/roles";
import { MobileTabBar } from "./mobile-tab-bar";

/** The public tab bar, with the Admin tab for staff. Reads the session: wrap it in <Suspense>. */
export async function PublicTabBar() {
  const session = await getSession();
  return <MobileTabBar staff={!!session && isAdmin(session.user)} />;
}
