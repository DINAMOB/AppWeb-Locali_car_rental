"use client";

import { Link } from "@/i18n/navigation";
import { VEHICLE_VIEW_COOKIE, type VehicleView } from "@/lib/admin-vehicle-filter";

/**
 * Details (table) or grid (cards with the photo), as in a file explorer. The choice is kept in a
 * cookie, written before the link navigates, so the list opens the same way on the next visit.
 */
export function VehicleViewSwitch({
  label,
  current,
  views,
}: {
  label: string;
  current: VehicleView;
  views: { view: VehicleView; name: string; href: string }[];
}) {
  return (
    <nav aria-label={label} className="ml-auto">
      <div className="bg-background shadow-card rounded-card inline-flex gap-1 border p-1">
        {views.map(({ view, name, href }) => {
          const active = current === view;
          return (
            <Link
              key={view}
              href={href}
              aria-current={active ? "page" : undefined}
              onClick={() => {
                document.cookie = `${VEHICLE_VIEW_COOKIE}=${view}; path=/; max-age=31536000; samesite=lax`;
              }}
              className={`rounded-control inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium transition-colors ${
                active
                  ? "bg-selected text-selected-foreground font-semibold"
                  : "text-muted hover:bg-surface hover:text-foreground"
              }`}
            >
              <svg
                aria-hidden="true"
                viewBox="0 0 24 24"
                className="size-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                {view === "details" ? (
                  <path d="M4 6h16M4 12h16M4 18h16" />
                ) : (
                  <>
                    <rect x="4" y="4" width="7" height="7" rx="1" />
                    <rect x="13" y="4" width="7" height="7" rx="1" />
                    <rect x="4" y="13" width="7" height="7" rx="1" />
                    <rect x="13" y="13" width="7" height="7" rx="1" />
                  </>
                )}
              </svg>
              {name}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
