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
  return (
    <span
      data-tip
      className="group/tip relative inline-flex cursor-help"
      {...(focusable && { tabIndex: 0 })}
    >
      {children}
      <span className="sr-only">, {text}</span>
      {/* Fixed, placed by TipLayer under (or above) the label: inside a sideways-scrolling table
          (ScrollX) an absolute bubble was clipped, grew the box, made its scrollbars come and go
          and jumped the table back. Out of the layout until shown (display, not opacity). Escape
          hides it; the ::before bridge keeps it open while the pointer moves onto it. */}
      <span
        aria-hidden="true"
        data-tip-bubble
        data-align={align}
        className="bg-inverse text-inverse-foreground rounded-control shadow-raised fixed z-50 hidden w-max max-w-64 px-3 py-2 text-left text-xs leading-snug font-normal tracking-normal whitespace-normal normal-case transition-[display,opacity] transition-discrete delay-150 group-hover/tip:block group-focus/tip:block group-data-dismissed/tip:hidden! before:absolute before:inset-x-0 before:-top-2 before:h-2 data-[align=center]:-translate-x-1/2 data-[side=top]:before:top-auto data-[side=top]:before:-bottom-2 max-sm:max-w-56 starting:opacity-0"
      >
        {text}
      </span>
    </span>
  );
}
