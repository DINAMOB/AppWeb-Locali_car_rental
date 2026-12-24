import type { CSSProperties, ReactNode } from "react";
import { Link } from "@/i18n/navigation";

/** A link for whoever may open the vehicle page (FLEET), the same text without a link otherwise. */
export function FleetLink({
  allowed,
  href,
  ...props
}: {
  allowed: boolean;
  href: string;
  className?: string;
  title?: string;
  "aria-label"?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  return allowed ? <Link href={href} {...props} /> : <span {...props} />;
}
