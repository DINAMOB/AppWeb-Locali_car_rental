"use client";

import { usePathname } from "next/navigation";
import type { SiteMessage } from "@/lib/client-environment";

const TONE: Record<SiteMessage["tone"], string> = {
  INFO: "border-info bg-info/10",
  SUCCESS: "border-success bg-success/10",
  WARNING: "border-warning bg-warning/10",
};

/** The customer pages only: nothing in the back office or the developer page. */
const OUTSIDE = /^\/[a-z]{2}\/(admin|developer)(\/|$)/;

export function CustomerChromeView({
  preview,
  message,
  decor,
}: {
  preview: { text: string; back: string; locale: string } | null;
  message: SiteMessage | null;
  decor: string | null;
}) {
  const path = usePathname();
  if (OUTSIDE.test(path)) return null;
  return (
    <>
      {preview && (
        <div className="bg-inverse text-inverse-foreground">
          {/* A plain post (api/view-as): the back office loads afresh. */}
          <form
            method="post"
            action="/api/view-as"
            className="wrap flex flex-wrap items-center justify-between gap-2 py-2 text-sm"
          >
            <input type="hidden" name="locale" value={preview.locale} />
            <input type="hidden" name="stop" value="1" />
            <span>{preview.text}</span>
            <button type="submit" className="min-h-11 font-semibold underline">
              {preview.back}
            </button>
          </form>
        </div>
      )}
      {decor && (
        // Decoration only: the season's pictures, repeated across the page.
        <div
          aria-hidden="true"
          className="bg-surface overflow-hidden py-1 text-center text-lg whitespace-nowrap"
        >
          {Array.from({ length: 6 }, () => decor).join("  ")}
        </div>
      )}
      {message && (
        <div className={`border-b border-l-4 ${TONE[message.tone]}`}>
          <p className="wrap py-2.5 text-sm font-medium">{message.text}</p>
        </div>
      )}
    </>
  );
}
