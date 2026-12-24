"use client";

import { useId, useState, type ReactNode } from "react";
import { LineIcon } from "@/components/line-icon";
import { PANEL } from "./console-panel";

/**
 * A card of details: open on a wide screen, where it stands beside the work to do. Phones: folded
 * behind its title and the one thing worth reading there, so the work stays in view.
 */
export function PhoneFold({
  title,
  aside,
  children,
}: {
  title: string;
  /** Said on the folded line: an amount, a plate, a name. */
  aside: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <section aria-labelledby={`${id}t`} className={`${PANEL} md:p-5`}>
      <h2 id={`${id}t`} className="text-muted text-[0.9375rem] font-semibold max-md:hidden">
        {title}
      </h2>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => setOpen(!open)}
        className="flex min-h-15 w-full items-center gap-3 px-4 text-left md:hidden"
      >
        <span className="flex-1 text-[1.0625rem] font-semibold">{title}</span>
        <span className="text-muted min-w-0 truncate text-[0.9375rem]">{aside}</span>
        <LineIcon
          name="chevronDown"
          className={`size-5 transition-transform motion-reduce:transition-none ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div id={id} className={`max-md:px-4 max-md:pb-4 md:mt-3 ${open ? "" : "max-md:hidden"}`}>
        {children}
      </div>
    </section>
  );
}
