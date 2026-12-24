import type { ConsoleIconName } from "@/server/admin-nav";

// One stroke family (24 px grid, 1.6 stroke, round caps), like the phone tab bar icons.
const PATHS: Record<ConsoleIconName, string> = {
  dashboard: "M4 4h7v9H4zM13 4h7v5h-7zM13 11h7v9h-7zM4 15h7v5H4z",
  planning: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3M8 17h3",
  // A checklist: the task list.
  tasks: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  bookings: "M4 6h16v5a2 2 0 0 0 0 4v3H4v-3a2 2 0 0 0 0-4zM14 6v12",
  vehicles:
    "M4 16.5V13l2-5h12l2 5v3.5M4 16.5h16M7.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  discounts: "M20 12 12 20 4 12V4h8zM8.5 8.5h.01",
  users:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6",
  verifications: "M4 5h16v14H4zM8 10a2 2 0 1 0 0 .01M6 16a2.5 2.5 0 0 1 5 0M14 9h3M14 13h3",
  drivers: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  payments: "M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6M9 16h3",
  legal: "M12 4v16M5 20h14M6 8h12M6 8l-3 6a3 3 0 0 0 6 0zM18 8l-3 6a3 3 0 0 0 6 0z",
  emails: "M3 6h18v12H3zM3 7l9 6 9-6",
  // A browser window: the customer environment (D66).
  site: "M3 5h18v14H3zM3 9h18M6 7h.01M8.5 7h.01",
  // A page with a folded corner and lines: the PDF documents (D61).
  documents: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 15h6M9 18h4",
  // A handshake drawn as two linked hands: the after-sales partner.
  partner: "M3 12l4-4 4 2 3-3 7 7-3 3M3 12l6 6 2-2M11 16l2 2M14 13l3 3",
  // A van: deliveries.
  delivery:
    "M2 7h11v9H2zM13 10h4l3 3v3h-7M6.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3ZM16.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3Z",
  // A sparkle: what is new.
  updates:
    "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z",
  // A wrench: the after-sales courtesy cars (distinct from the partner's handshake).
  sav: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z",
  // A fuel pump: the return fees, late return and fuel (D59).
  returnFees:
    "M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M3 20h13M7 8h5M14 9h2l2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3",
  // Sliders: the options added to a rental (distinct from the vehicles).
  options: "M4 7h10M18 7h2M16 5v4M4 17h4M12 17h8M10 15v4",
  audit: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  tutorial: "M12 4 2 9l10 5 10-5zM6 11v5c0 1.5 2.7 3 6 3s6-1.5 6-3v-5M22 9v6",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01",
  support:
    "M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
};

export function ConsoleIcon({
  name,
  className = "size-5",
}: {
  name: ConsoleIconName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${className} shrink-0`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  );
}
