"use client";

import { useSyncExternalStore } from "react";

const subscribe = (onChange: () => void) => {
  window.addEventListener("popstate", onChange);
  return () => window.removeEventListener("popstate", onChange);
};
const clientSnapshot = () => window.location.search;
const serverSnapshot = () => "";

/**
 * The page's query string, read in the browser only: empty in the prerendered HTML, the real
 * one right after hydration (same component, no remount). Unlike useSearchParams it needs no
 * <Suspense>, so a form that only uses the query for hints (?next=, ?error=) is part of the
 * static shell and shows at once instead of popping in and pushing the page down.
 * Only for pages reached by a full load or a navigation from another route: a query-only
 * client navigation on the same page is not seen.
 */
export function useLocationSearch(): URLSearchParams {
  const search = useSyncExternalStore(subscribe, clientSnapshot, serverSnapshot);
  return new URLSearchParams(search);
}
