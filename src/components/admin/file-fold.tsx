import type { ReactNode } from "react";
import { LineIcon } from "@/components/line-icon";
import { PANEL } from "./console-panel";

/**
 * One block of a file (D71): its title and the one thing worth reading there, the rest on demand.
 * Same on every screen. A link to an id inside opens it (OpenOnHash).
 */
export function FileFold({
  id,
  title,
  aside,
  tone = "plain",
  open = false,
  children,
}: {
  id: string;
  title: string;
  /** Said on the folded line: an amount, a state, a number. */
  aside?: ReactNode;
  tone?: "plain" | "warning" | "danger";
  /** Open at first: something in it is waiting. */
  open?: boolean;
  children: ReactNode;
}) {
  return (
    <details
      id={id}
      open={open}
      className={`${PANEL} group/fold scroll-mt-24 print:hidden ${tone === "warning" ? "border-warning" : ""}`}
    >
      <summary className="flex min-h-15 cursor-pointer list-none items-center gap-3 px-4 md:px-5 [&::-webkit-details-marker]:hidden">
        <h2
          className={`flex-1 text-[1.0625rem] font-semibold ${tone === "danger" ? "text-danger" : ""}`}
        >
          {title}
        </h2>
        {aside && (
          <span
            className={`min-w-0 truncate text-[0.9375rem] ${tone === "warning" ? "text-warning font-semibold" : "text-muted"}`}
          >
            {aside}
          </span>
        )}
        <LineIcon
          name="chevronDown"
          className="size-5 transition-transform group-open/fold:rotate-180 motion-reduce:transition-none"
        />
      </summary>
      <div className="space-y-4 px-4 pt-1 pb-4 md:px-5 md:pb-5">{children}</div>
    </details>
  );
}
