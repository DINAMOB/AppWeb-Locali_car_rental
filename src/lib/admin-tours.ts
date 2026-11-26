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
      { id: "today", path: "/admin", tab: "today", target: "[aria-labelledby=today]" },
      { id: "checklist", path: BOOKING, target: "[aria-labelledby=steps]", permission: "BOOKINGS" },
      {
        id: "licence",
        path: BOOKING,
        // The link exists while the licence is still to verify; otherwise, the checklist.
        target: ["[aria-labelledby=steps] a[href*='verifications']", "[aria-labelledby=steps]"],
        permission: "BOOKINGS",
      },
      { id: "deposit", path: BOOKING, target: "#deposit", permission: "BOOKINGS" },
      // Shown while something is to pay; otherwise the deposit and payment card.
      { id: "payment", path: BOOKING, target: ["#payment", "#deposit"], permission: "BOOKINGS" },
      { id: "pickup", path: BOOKING, target: "#inspection-PICKUP", permission: "BOOKINGS" },
      { id: "return", path: BOOKING, target: "#inspection-RETURN", permission: "BOOKINGS" },
      { id: "scans", path: BOOKING, target: "[aria-labelledby=scans]", permission: "BOOKINGS" },
      {
        id: "backInService",
        path: "/admin/vehicles",
        target: "[data-tour=vehicle-list]",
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
        target: "[data-tour=client-search]",
        permission: "BOOKINGS",
      },
      {
        id: "planning",
        path: "/admin/planning",
        target: "[data-tour=planning-grid]",
        permission: "BOOKINGS",
      },
      { id: "requests", path: "/admin", tab: "priority", target: "[aria-labelledby=to-handle]" },
      { id: "cancel", path: BOOKING, target: "[aria-labelledby=cancel]", permission: "BOOKINGS" },
    ],
  },
  {
    id: "incidents",
    steps: [
      { id: "late", path: "/admin", tab: "priority", target: "[aria-labelledby=to-handle]" },
      {
        id: "noShow",
        path: "/admin/bookings",
        target: "[data-tour=booking-list]",
        permission: "BOOKINGS",
      },
      { id: "damage", path: BOOKING, target: "#inspection-RETURN", permission: "BOOKINGS" },
      {
        id: "fleetState",
        path: "/admin/vehicles",
        target: "[data-tour=vehicle-list]",
        permission: "FLEET",
      },
      { id: "garage", path: VEHICLE, target: "#calendar", permission: "FLEET" },
      { id: "repairs", path: VEHICLE, target: "[data-tour=damages]", permission: "FLEET" },
      {
        id: "alerts",
        path: "/admin",
        tab: "fleet",
        target: ["[aria-labelledby=fleet]", "[data-tour=dashboard-tabs]"],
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
        id: "verifications",
        path: "/admin/verifications",
        target: "main h1",
        permission: "CUSTOMERS",
      },
      { id: "emails", path: "/admin/emails", target: "main h1", permission: "LEGAL" },
      { id: "legal", path: "/admin/legal", target: "main h1", permission: "LEGAL" },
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
