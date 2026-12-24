"use client";

import { Link, usePathname } from "@/i18n/navigation";
import { NAV_LINK } from "./ui";

/** Header link, underlined in orange on its own section. Reads the path: wrap it in <Suspense>. */
export function NavLink({
  href,
  label,
  className = "",
}: {
  href: string;
  label: string;
  className?: string;
}) {
  const pathname = usePathname();
  const current = pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={current ? "page" : undefined}
      className={`${NAV_LINK} aria-[current=page]:after:h-[3px] aria-[current=page]:after:scale-x-100 ${className}`}
    >
      {label}
    </Link>
  );
}
