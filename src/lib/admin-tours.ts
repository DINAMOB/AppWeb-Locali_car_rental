// Guided tours of the back office (/admin/tutorial, TourGuide): bubbles on the real screens that
// say what to do and why, step by step. They never click, type or change anything (decision D30).
// Texts: messages/<locale>.json, Tutorial.tours.<tour>.steps.<step>.

import type { AdminPermission } from "@/server/roles";

export type TourStep = {
  /** Translation key under Tutorial.tours.<tour>.steps. */
  id: string;
  /** Page of the step, without the language: "/admin", "/admin/bookings/[id]" (any booking). */
  path: string;
  /** Required `?tab=` of a tabbed page. */
  tab?: string;
  /**
   * CSS selector of what the bubble points at, or several tried in order (the first one shown):
   * a part that only appears in some cases falls back to the nearest one. None found: the bubble
   * docks at the bottom and says the part is not shown right now.
   */
  target?: string | string[];
  /** Right needed to open the page; steps the staff member cannot open are left out. */
  permission?: AdminPermission;
};

export type Tour = { id: string; steps: TourStep[] };

const BOOKING = "/admin/bookings/[id]";
const VEHICLE = "/admin/vehicles/[id]";

export const TOURS: Tour[] = [
  {
    id: "day",
    steps: [
      { id: "dashboard", path: "/admin", target: "[data-tour=dashboard-tabs]" },
      {
        id: "today",
        path: "/admin",
        tab: "today",
        target: "[aria-labelledby=today]",
        permission: "BOOKINGS",
      },
      { id: "checklist", path: BOOKING, target: "[aria-labelledby=steps]", permission: "BOOKINGS" },
      {
        id: "licence",
        path: BOOKING,
        // The button exists while the licence is still to check; otherwise, the checklist.
        target: ["[data-tour=license-seen]", "[aria-labelledby=steps]"],
        permission: "BOOKINGS",
      },
      {
        id: "deposit",
        path: BOOKING,
        target: ["#deposit", "[aria-labelledby=steps]"],
        permission: "BOOKINGS",
      },
      // One step shows at a time: the bubble falls back to the block of steps.
      {
        id: "payment",
        path: BOOKING,
        target: ["#payment", "[aria-labelledby=steps]"],
        permission: "BOOKINGS",
      },
      {
        id: "pickup",
        path: BOOKING,
        target: ["#inspection-PICKUP", "[aria-labelledby=steps]"],
        permission: "BOOKINGS",
      },
      {
        id: "return",
        path: BOOKING,
        target: ["#inspection-RETURN", "[aria-labelledby=steps]"],
        permission: "BOOKINGS",
      },
      // The state after the return (D53) sits on the return check, for the fleet staff only.
      {
        id: "afterReturn",
        path: BOOKING,
        // On the return report itself, opened from this step.
        target: ["#inspection-RETURN", "[aria-labelledby=steps]"],
        permission: "FLEET",
      },
    ],
  },
  {
    id: "bookings",
    steps: [
      {
        id: "newBooking",
        path: "/admin/bookings",
        target: "[data-tour=new-booking]",
        permission: "BOOKINGS",
      },
      {
        id: "client",
        path: "/admin/bookings/new",
        target: "[data-tour=client-search]",
        permission: "BOOKINGS",
      },
      {
        id: "paper",
        path: "/admin/bookings/new",
        target: "[data-tour=booking-kind]",
        permission: "BOOKINGS",
      },
      {
        id: "planning",
        path: "/admin/planning",
        // Phones show one day at a time instead of the grid.
        target: ["[data-tour=planning-grid]", "[data-tour=planning-day]"],
        permission: "BOOKINGS",
      },
      {
        id: "requests",
        path: "/admin",
        tab: "priority",
        target: "[aria-labelledby=to-handle]",
        permission: "BOOKINGS",
      },
      { id: "cancel", path: BOOKING, target: "#cancel", permission: "BOOKINGS" },
    ],
  },
  {
    id: "incidents",
    steps: [
      {
        id: "late",
        path: "/admin",
        tab: "priority",
        target: "[aria-labelledby=to-handle]",
        permission: "BOOKINGS",
      },
      {
        id: "noShow",
        path: "/admin/bookings",
        target: "[data-tour=booking-list]",
        permission: "BOOKINGS",
      },
      {
        id: "damage",
        path: BOOKING,
        target: ["#inspection-RETURN", "[aria-labelledby=steps]"],
        permission: "BOOKINGS",
      },
      {
        id: "fleetState",
        path: "/admin/vehicles",
        target: "[data-tour=vehicle-list]",
        permission: "FLEET",
      },
      // The vehicle file is in tabs (D52): on another tab, the bubble points at the tabs instead.
      {
        id: "garage",
        path: VEHICLE,
        target: ["#calendar", "[data-tour=vehicle-tabs]"],
        permission: "FLEET",
      },
      {
        id: "repairs",
        path: VEHICLE,
        target: ["[data-tour=damages]", "[data-tour=vehicle-tabs]"],
        permission: "FLEET",
      },
      {
        id: "alerts",
        path: "/admin",
        tab: "fleet",
        target: ["[aria-labelledby=fleet]", "[data-tour=dashboard-tabs]"],
        // The fleet tab of the dashboard is only shown with the fleet right.
        permission: "FLEET",
      },
    ],
  },
  {
    id: "management",
    steps: [
      { id: "invoices", path: "/admin/payments", target: "main h1", permission: "PAYMENTS" },
      {
        id: "discounts",
        path: "/admin/discounts",
        target: "[aria-labelledby=discount-list]",
        permission: "MARKETING",
      },
      {
        id: "options",
        path: "/admin/vehicles/options",
        target: "[data-tour=option-catalogue]",
        permission: "FLEET",
      },
      { id: "emails", path: "/admin/emails", target: "main h1", permission: "LEGAL" },
      { id: "legal", path: "/admin/legal", target: "main h1", permission: "LEGAL" },
      { id: "documents", path: "/admin/documents", target: "main h1", permission: "LEGAL" },
      { id: "team", path: "/admin/users", target: "[aria-labelledby=team]" },
      { id: "audit", path: "/admin/audit", target: "main h1", permission: "AUDIT" },
    ],
  },
];

/** Steps a staff member can open, as their positions in the tour. */
export function allowedSteps(tour: Tour, can: (p: AdminPermission) => boolean): number[] {
  return tour.steps.flatMap((s, i) => (!s.permission || can(s.permission) ? [i] : []));
}

/** A record id is a uuid: "/admin/bookings/new" is not "a booking". */
const RECORD_ID = "[0-9a-f-]{36}";

/**
 * Whether the page shown is the step's page. "[id]" stands for any one record (the staff member
 * opens a booking or a vehicle of their choice); `pathname` has no language prefix.
 */
export function onStepPage(step: TourStep, pathname: string, tab: string | null): boolean {
  const pattern = new RegExp("^" + step.path.split("[id]").join(RECORD_ID) + "/?$");
  if (!pattern.test(pathname)) return false;
  return step.tab ? tab === step.tab : !tab || step.path !== "/admin";
}

/** A step on "any booking" or "any vehicle": staff opens one; the tour cannot pick it. */
export const isPickStep = (step: TourStep) => step.path.includes("[id]");

/** Where "Next" goes for a step on a fixed page; null when staff must open a record first. */
export function stepHref(step: TourStep): string | null {
  if (isPickStep(step)) return null;
  return step.tab ? `${step.path}?tab=${step.tab}` : step.path;
}
