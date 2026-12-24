// Same stroke family as the console and tab bar icons (24 px grid, 1.6 stroke, round caps).
const wheel = (cx: number, r = 1.8, cy = 16) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

const PATHS = {
  // Home facts
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  tag: "M20 12 12 20 4 12V4h8zM8.5 8.5h.01",
  road: "M8 3 4 21M16 3l4 18M12 4v2.5M12 10.5v3M12 17.5V20",
  idCard: "M4 5h16v14H4zM8 10a2 2 0 1 0 0 .01M6 16a2.5 2.5 0 0 1 5 0M14 9h3M14 13h3",
  // Home steps
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h3M13 14h3M8 17h3",
  phoneCheck: "M7 2.5h10v19H7zM11 18.5h2M9.5 10.5l2 2 3.5-4",
  key: "M3.5 15.5a4 4 0 1 0 8 0 4 4 0 1 0-8 0M10.4 12.6 20 3M16.5 6.5l2.5 2.5M14 9l2 2",
  // Account shortcuts
  document: "M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6",
  user: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4.5 21a7.5 7.5 0 0 1 15 0",
  lock: "M5 11h14v10H5zM8 11V7a4 4 0 0 1 8 0v4M12 15v2",
  // Actions and facts of the customer screens (mockup 2026-12-24)
  arrowLeft: "M19 12H5M11 6l-6 6 6 6",
  arrowRight: "M5 12h14M13 6l6 6-6 6",
  chevronRight: "M9 6l6 6-6 6",
  chevronDown: "M6 9l6 6 6-6",
  close: "M6 6l12 12M18 6 6 18",
  sliders: "M4 7h9M17 7h3M15 5v4M4 17h3M11 17h9M9 15v4",
  check: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM8.5 12.2l2.4 2.4 4.6-5",
  tick: "M5 12.5l4.5 4.5L19 7.5",
  alert:
    "M12 9v4M12 17h.01M10.3 3.9 2.4 18a2 2 0 0 0 1.7 3h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z",
  wait: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2",
  blocked: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM5.7 5.7l12.6 12.6",
  wrench: "M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z",
  wallet: "M4 7.5A2.5 2.5 0 0 1 6.5 5H18v3M4 7.5V18a2 2 0 0 0 2 2h14V8H6.5M16.5 14h.01",
  card: "M3 6h18v13H3zM3 10.5h18M7 15h3",
  cash: "M3 7h18v11H3zM12 15a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5ZM6.5 12.5h.01M17.5 12.5h.01",
  cheque: "M4 6h16v13H4zM7.5 10h5M7.5 14h3M14 14.5l1.2 1L17.5 13",
  transfer: "M7 17 17 7M9 7h8v8",
  pin: "M12 21s7-6.2 7-11.5a7 7 0 0 0-14 0C5 14.8 12 21 12 21ZM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5Z",
  route: "M20 4 4 11l6.5 2.5L13 20z",
  phone:
    "M6.5 3.5h3l1.6 4.2-2 1.6a12 12 0 0 0 5.6 5.6l1.6-2 4.2 1.6v3a2 2 0 0 1-2.2 2A16.5 16.5 0 0 1 4.5 5.7a2 2 0 0 1 2-2.2Z",
  mail: "M3 6h18v12H3zM3 7l9 6 9-6",
  seats:
    "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7ZM2.5 20a6.5 6.5 0 0 1 13 0M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14a6 6 0 0 1 3.5 6",
  gearbox:
    "M5 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM12 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM5 9v6M12 9v6M5 12h12a2 2 0 0 0 2-2V9",
  fuel: "M5 20V5a1 1 0 0 1 1-1h7a1 1 0 0 1 1 1v15M3 20h13M7 8h5M14 9h2l2 2v6a1.5 1.5 0 0 0 3 0V8l-3-3",
  extend: "M4 6h16v7M4 6v14h9M4 10h16M8 3v4M16 3v4M18 15v6M15 18h6",
  car: "M4 16.5V13l2-5h12l2 5v3.5M4 16.5h16M7.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4ZM16.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4Z",
  search: "M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  trash: "M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5",
  pencil: "M4 20h4L19 9l-4-4L4 16zM13 7l4 4",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  out: "M7 17 17 7M9 7h8v8",
  back: "M19 12H5M11 6l-6 6 6 6",
  shield: "M12 3l7.5 3v5.5c0 4.5-3 7.8-7.5 9.5-4.5-1.7-7.5-5-7.5-9.5V6z",
  signOut: "M14 4H5v16h9M10 12h11M17.5 8.5 21 12l-3.5 3.5",
  camera: "M4 8h3.5L9 5.5h6L16.5 8H20v11H4zM12 16.5a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4Z",
  // Vehicle categories, side views: the silhouette tells them apart at a glance.
  CITY: `M5.2 16H2.5v-4L5 7h9l3.5 4 3.5 1v4h-2.7M8.8 16h5.9M5 11h12.2M10.5 7v4${wheel(7)}${wheel(16.5)}`,
  COMPACT: `M4.2 16H2v-3.5l2-1L7 7h8l3.5 4.5 3.5.8V16h-2.2M7.8 16h8.4M4.5 11.5h13.8M11 7v4.5${wheel(6)}${wheel(18)}`,
  SUV: `M4.2 16H2v-5l2.5-5h12l3 4.5 2.5.8V16h-2.2M7.8 16h8.4M3 10.5h16.3M10 6v4.5M6.5 4h7${wheel(6)}${wheel(18)}`,
  MINIVAN: `M4.2 16H2V9l3-4h13l4 6v5h-2.2M7.8 16h8.4M2.5 9.5h17M9 5v4.5M14.5 5v4.5${wheel(6)}${wheel(18)}`,
  VAN: `M4.2 16H2V4h13v4h3.5l3.5 4v4h-2.2M7.8 16h8.4M15 8v8M15 12h6.5${wheel(6)}${wheel(18)}`,
} satisfies Record<string, string>;

export type LineIconName = keyof typeof PATHS;

/** Decorative line icon: the text beside it carries the meaning. */
export function LineIcon({
  name,
  className = "",
}: {
  name: LineIconName;
  /** 24 px unless it says otherwise ("size-5"). */
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={`${/(^|\s)size-/.test(className) ? "" : "size-6"} ${className} shrink-0`}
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
