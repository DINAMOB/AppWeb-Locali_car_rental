import type { ReactNode } from "react";
import { INFO_TERM, INFO_VALUE } from "@/components/ui";

/**
 * Labelled information (company details, a driver, a booking): one row per item, the label
 * small and grey, the value in the text colour, so it reads apart from titles and from
 * explanations (docs/charte-graphique.md).
 */
export function InfoList({
  rows,
  missing,
}: {
  rows: [label: string, value: ReactNode][];
  /** Shown in red instead of an empty value, so it gets filled in. */
  missing?: string;
}) {
  return (
    <dl className="rounded-card divide-y border">
      {rows.map(([label, value]) => (
        <div key={label} className="grid gap-x-6 gap-y-0.5 px-4 py-3 sm:grid-cols-[12rem_1fr]">
          <dt className={INFO_TERM}>{label}</dt>
          <dd className={value == null || value === "" ? "text-danger" : INFO_VALUE}>
            {value == null || value === "" ? missing : value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
