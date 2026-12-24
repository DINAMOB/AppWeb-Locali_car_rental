import type { ReactNode } from "react";
import { Tip } from "@/components/tip";
import { Link } from "@/i18n/navigation";

export type FilterChip = {
  key: string;
  label: ReactNode;
  href: string;
  count?: number;
  active: boolean;
  /** Something to deal with behind this filter: said in red. */
  alert?: boolean;
  /** What the filter gathers, on hover. */
  hint?: string;
};

/** Quick filters above a list, one tap each, with their count. Phones: one row that scrolls. */
export function FilterChips({ label, chips }: { label: string; chips: FilterChip[] }) {
  return (
    <nav
      aria-label={label}
      className="max-md:mx-[calc(50%-50vw)] max-md:[scrollbar-width:none] max-md:overflow-x-auto max-md:px-[calc(50vw-50%)] print:hidden"
    >
      <ul className="flex gap-2 max-md:w-max md:flex-wrap">
        {chips.map((c) => (
          <li key={c.key}>
            <Link
              href={c.href}
              aria-current={c.active ? "page" : undefined}
              className={`rounded-control inline-flex min-h-11 items-center gap-2 border px-3.5 text-[0.9375rem] font-medium whitespace-nowrap transition-colors ${
                c.active
                  ? "bg-selected text-selected-foreground border-transparent"
                  : `border-field bg-field-background hover:border-foreground ${c.alert ? "text-danger" : ""}`
              }`}
            >
              {c.hint ? (
                <Tip text={c.hint}>
                  <span>{c.label}</span>
                </Tip>
              ) : (
                c.label
              )}
              {c.count !== undefined && (
                <span className="font-semibold tabular-nums">{c.count}</span>
              )}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
