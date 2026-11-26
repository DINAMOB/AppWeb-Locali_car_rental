import type { ReactNode } from "react";

/**
 * Explains a short label (a pill, a count, a status) on hover and, when `focusable`, on keyboard
 * focus: "3 to plan" alone says little. The text is also read by screen readers, right after
 * the label. Not focusable inside a link or a button (the link itself gets the focus).
 */
export function Tip({
  text,
  children,
  focusable = false,
  align = "center",
}: {
  text: string;
  children: ReactNode;
  focusable?: boolean;
  /** Where the bubble sits under the label; "start" near the left edge of the screen. */
  align?: "center" | "start" | "end";
}) {
  const position =
    align === "start" ? "left-0" : align === "end" ? "right-0" : "left-1/2 -translate-x-1/2";
  return (
    <span
      data-tip
      className="group/tip relative inline-flex cursor-help"
      {...(focusable && { tabIndex: 0 })}
    >
      {children}
      <span className="sr-only">, {text}</span>
      {/* Escape hides it (TipDismiss); the ::before bridge keeps it open while the pointer
          moves onto it. Out of the layout until shown (display, not opacity): a hidden bubble near the edge of
          a wide table made it scroll into empty space, and widened the page on phones. */}
      <span
        aria-hidden="true"
        className={`bg-inverse text-inverse-foreground rounded-control shadow-raised absolute top-full z-50 mt-2 hidden w-max max-w-64 px-3 py-2 text-left text-xs leading-snug font-normal tracking-normal whitespace-normal normal-case transition-[display,opacity] transition-discrete delay-150 group-hover/tip:block group-focus/tip:block group-data-dismissed/tip:hidden! before:absolute before:inset-x-0 before:-top-2 before:h-2 max-sm:max-w-56 starting:opacity-0 ${position}`}
      >
        {text}
      </span>
    </span>
  );
}
