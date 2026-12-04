/**
 * Cookie that remembers the folded back office side menu across pages and visits. Written by
 * the menu (console-nav.tsx), read by admin/layout.tsx so the page renders folded at once.
 * Shared from here: a constant exported by a "use client" module is not a string on the server.
 */
export const CONSOLE_NAV_COOKIE = "locali-console-nav";
