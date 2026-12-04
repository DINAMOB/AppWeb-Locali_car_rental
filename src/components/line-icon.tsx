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
  className = "size-6",
}: {
  name: LineIconName;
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
