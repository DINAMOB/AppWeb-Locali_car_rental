import type { ReactNode } from "react";
import { ScrollX } from "./scroll-x";
import { LABEL } from "./ui";

/**
 * A column header, already translated. A plain string is a normal text column.
 * - numeric: right-aligned tabular figures (amounts, counts)
 * - hideBelow: secondary column left out on narrow screens (phone at the counter)
 * - srOnly: header read by screen readers but not shown (action columns)
 */
export type Column =
  string | { label: string; numeric?: boolean; hideBelow?: "sm" | "md"; srOnly?: boolean };

const HIDE = { sm: "max-sm:hidden", md: "max-md:hidden" } as const;

/** Minimal table for admin lists. */
export function DataTable({
  headers,
  rows,
  label,
  rowLink = false,
}: {
  headers: Column[];
  rows: ReactNode[][];
  /**
   * The link in each row's first cell opens from anywhere on the row (owner request): its hit
   * area stretches over the row. Other links and buttons of the row stay on top, clickable.
   */
  rowLink?: boolean;
  /** Name of the scrollable region, when the table can be wider than the screen. */
  label?: string;
}) {
  const columns = headers.map((h) => (typeof h === "string" ? { label: h } : h));
  const cellClass = (j: number) => {
    const c = columns[j];
    if (!c) return "px-3 py-3";
    return [
      "px-3 py-3",
      c.numeric && "text-right tabular-nums whitespace-nowrap",
      c.hideBelow && HIDE[c.hideBelow],
    ]
      .filter(Boolean)
      .join(" ");
  };
  return (
    // Focusable when it scrolls sideways, so keyboard users can scroll it too.
    <ScrollX
      className="scroll-shadow-x relative"
      {...(label ? { role: "region", "aria-label": label, tabIndex: 0 } : {})}
    >
      {/* Links in cells get a 44 px tall hit area; the look is unchanged. */}
      {/* Phones: the table keeps its natural width and scrolls sideways in its box, each cell
          at most ~14rem: a reference or a date stays on one line instead of four. */}
      <table className="w-full text-left text-sm max-sm:w-max max-sm:min-w-full max-sm:[&_td]:max-w-56 [&_td_a]:relative [&_td_a]:before:absolute [&_td_a]:before:-inset-x-1 [&_td_a]:before:-inset-y-3 [&_td_a]:before:content-[''] max-sm:[&_th]:max-w-56">
        <thead>
          <tr className="border-b">
            {/* App-style head (DESIGN.md, back office): small muted capitals, the rows carry
                the weight. */}
            {columns.map((c, j) => (
              <th key={j} scope="col" className={`${cellClass(j)} ${LABEL} text-muted`}>
                {c.srOnly ? <span className="sr-only">{c.label}</span> : c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((cells, i) => (
            <tr
              key={i}
              className={`hover:bg-surface border-b transition-colors last:border-0 ${rowLink ? "relative cursor-pointer" : ""}`}
            >
              {cells.map((cell, j) => (
                <td
                  key={j}
                  className={`${cellClass(j)} ${rowLink && j === 0 ? "[&_a]:!static [&_a]:before:!inset-0" : ""}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </ScrollX>
  );
}
