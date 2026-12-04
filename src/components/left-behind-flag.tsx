"use client";

import { useEffect } from "react";

/**
 * Tells globals.css that a page marker ([data-console], [data-settings]) is no longer the page
 * shown. Next keeps the routes left behind in the document, hidden (React Activity), so a CSS
 * rule like `body:has([data-console])` would keep restyling the next page (the public site kept
 * the console's grey ground and lost its footer after a visit to the back office). React runs
 * this effect's cleanup when the route is hidden, and the effect again when it shows: the
 * attribute `data-left-<name>` on <body> is set exactly while the marked page is away.
 * Server-rendered pages have no attribute, so the first paint is right without JavaScript.
 */
export function LeftBehindFlag({ name }: { name: "console" | "settings" }) {
  useEffect(() => {
    const attribute = `data-left-${name}`;
    document.body.removeAttribute(attribute);
    return () => document.body.setAttribute(attribute, "");
  }, [name]);
  return null;
}
