"use client";

import { useEffect } from "react";
import { usePathname } from "@/i18n/navigation";

/** Session key of the last back office page seen, read by the problem report form. */
export const LAST_ADMIN_PAGE_KEY = "locali:last-admin-page";

/**
 * Remembers the back office page the person is on, so "Report a problem" says where it happened
 * without asking. The report page itself is not recorded.
 */
export function PageTracker() {
  const pathname = usePathname();
  useEffect(() => {
    if (pathname.startsWith("/admin/support")) return;
    try {
      sessionStorage.setItem(
        LAST_ADMIN_PAGE_KEY,
        `${window.location.pathname}${window.location.search}`,
      );
    } catch {
      // Private mode: nothing remembered, the form field stays empty.
    }
  }, [pathname]);
  return null;
}
