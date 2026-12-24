"use client";

import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";
import { Link } from "@/i18n/navigation";
import { periodQuery } from "@/lib/booking-link";

/**
 * Back to the fleet list with the dates of the URL: the vehicle page changes them in place
 * (VehicleQuote, history.replaceState), so they are read here at render time, never from the
 * server's first query. The list then shows the free cars and their totals again.
 */
export function BackToListLink({
  className,
  label,
  children,
}: {
  className: string;
  /** Accessible name, when the link shows only an arrow. */
  label?: string;
  children: ReactNode;
}) {
  const params = useSearchParams();
  const query = periodQuery(Object.fromEntries(params.entries()));
  return (
    <Link href={{ pathname: "/cars", query }} className={className} aria-label={label}>
      {children}
    </Link>
  );
}
