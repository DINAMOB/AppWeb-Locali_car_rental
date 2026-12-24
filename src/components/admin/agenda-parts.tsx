import type { ReactNode } from "react";
import type { AgendaTask } from "@/lib/agenda";

// Pieces shared by the dashboard blocks (agenda.tsx, fleet-watch.tsx): row actions, the kind of a
// task, the plate, the icons.

/** Row action: outlined so it reads as a button, quieter than the page's main action. */
export const ROW_ACTION =
  "rounded-control border-field bg-field-background hover:border-foreground inline-flex min-h-10 items-center gap-2 border px-3 text-sm font-medium whitespace-nowrap transition-colors";
/** Same shape, filled: what is late is the first thing to do. */
export const ROW_ACTION_URGENT =
  "rounded-control bg-primary text-primary-foreground shadow-card inline-flex min-h-10 items-center gap-2 px-3 text-sm font-medium whitespace-nowrap";
/** A visible link inside a row (phone, vehicle file). */
export const ROW_LINK = "text-link underline underline-offset-2 hover:no-underline";

/** Kind of task, as a word with its sign: never colour alone. */
export function KindTag({
  kind,
  done,
  children,
}: {
  kind: AgendaTask["kind"];
  done: boolean;
  children: ReactNode;
}) {
  const late = kind === "lateDeparture" || kind === "lateReturn";
  const icon =
    kind === "appointment" ? (
      <WrenchIcon />
    ) : kind === "departure" || kind === "lateDeparture" ? (
      <KeyIcon />
    ) : (
      <ReturnIcon />
    );
  return (
    <span
      className={`inline-flex items-center gap-1.5 text-sm font-medium ${
        late ? "text-danger" : done ? "text-muted" : ""
      }`}
    >
      {icon}
      {children}
    </span>
  );
}

/** Registration plate, framed: what staff looks for in the car park. `large` on phones. */
export function Plate({ children, large = false }: { children: ReactNode; large?: boolean }) {
  return (
    <span
      className={`border-foreground bg-background text-foreground inline-block rounded-[6px] border font-mono leading-none font-medium tracking-wide whitespace-nowrap ${large ? "px-2 py-1.5 text-base" : "px-1.5 py-1 text-sm"}`}
    >
      {children}
    </span>
  );
}

const iconProps = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 2,
  strokeLinecap: "round",
  strokeLinejoin: "round",
  "aria-hidden": true,
  className: "size-4 shrink-0",
} as const;

export function KeyIcon() {
  return (
    <svg {...iconProps}>
      <circle cx="8" cy="15" r="4" />
      <path d="m10.85 12.15 8.65-8.65M18 5l2 2M15 8l2 2" />
    </svg>
  );
}

export function ReturnIcon() {
  return (
    <svg {...iconProps}>
      <path d="M9 14 4 9l5-5" />
      <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
    </svg>
  );
}

export function WrenchIcon() {
  return (
    <svg {...iconProps}>
      <path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z" />
    </svg>
  );
}

export function PhoneIcon() {
  return (
    <svg {...iconProps}>
      <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.1.9.4 1.8.7 2.7a2 2 0 0 1-.5 2.1L8 9.8a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.4c.9.3 1.8.6 2.7.7a2 2 0 0 1 1.7 2z" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg {...iconProps}>
      <path d="M20 6 9 17l-5-5" />
    </svg>
  );
}

export function AlertIcon() {
  return (
    <svg {...iconProps} className="size-5 shrink-0">
      <path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" />
      <path d="M12 9v4M12 17h.01" />
    </svg>
  );
}
