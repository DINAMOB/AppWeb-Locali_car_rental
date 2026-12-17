import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import fr from "../../messages/fr.json";
import en from "../../messages/en.json";
import { allowedSteps, onStepPage, stepHref, TOURS, type TourStep } from "./admin-tours";

describe("onStepPage", () => {
  const booking: TourStep = { id: "x", path: "/admin/bookings/[id]" };
  it("takes any record for an [id] step, and only that kind of page", () => {
    expect(onStepPage(booking, "/admin/bookings/8f0c1d2e-0000-4000-8000-000000000000", null)).toBe(
      true,
    );
    expect(onStepPage(booking, "/admin/bookings", null)).toBe(false);
    expect(onStepPage(booking, "/admin/bookings/new", null)).toBe(false);
  });
  it("tells the dashboard tabs apart", () => {
    const today: TourStep = { id: "x", path: "/admin", tab: "today" };
    const general: TourStep = { id: "x", path: "/admin" };
    expect(onStepPage(today, "/admin", "today")).toBe(true);
    expect(onStepPage(today, "/admin", null)).toBe(false);
    expect(onStepPage(general, "/admin", null)).toBe(true);
    expect(onStepPage(general, "/admin", "fleet")).toBe(false);
  });
});

describe("stepHref", () => {
  it("links fixed pages, never a record the tour cannot choose", () => {
    expect(stepHref({ id: "x", path: "/admin", tab: "priority" })).toBe("/admin?tab=priority");
    expect(stepHref({ id: "x", path: "/admin/bookings/[id]" })).toBeNull();
  });
});

describe("allowedSteps", () => {
  it("leaves out the steps of pages the staff member cannot open", () => {
    const day = TOURS.find((t) => t.id === "management")!;
    const steps = allowedSteps(day, (p) => p !== "FLEET");
    expect(steps).not.toContain(day.steps.findIndex((s) => s.permission === "FLEET"));
    expect(steps.length).toBe(day.steps.length - 1);
  });
});

describe("tour texts", () => {
  it("every step has a title and a text in both languages", () => {
    for (const messages of [fr, en]) {
      const tours = messages.Tutorial.tours as Record<
        string,
        { title: string; steps: Record<string, { title: string; body: string }> }
      >;
      for (const tour of TOURS) {
        expect(tours[tour.id]?.title, tour.id).toBeTruthy();
        for (const step of tour.steps) {
          expect(tours[tour.id].steps[step.id]?.title, `${tour.id}.${step.id}`).toBeTruthy();
          expect(tours[tour.id].steps[step.id]?.body, `${tour.id}.${step.id}`).toBeTruthy();
        }
      }
    }
  });
});

describe("tour targets", () => {
  // Every screen mark a step points at must exist (moving or removing one = update TOURS).
  const src = (function read(dir: string): string {
    return readdirSync(dir, { withFileTypes: true })
      .map((e) =>
        e.isDirectory()
          ? e.name === "generated"
            ? ""
            : read(join(dir, e.name))
          : e.name.endsWith(".tsx")
            ? readFileSync(join(dir, e.name), "utf8")
            : "",
      )
      .join("\n");
  })(fileURLToPath(new URL("..", import.meta.url)));
  /** Marks built from a template in the screens: the template written there. */
  const TEMPLATES: Record<string, string> = {
    "license-seen": "`${s.key}-seen`",
    "inspection-PICKUP": "`inspection-${kind}`",
    "inspection-RETURN": "`inspection-${kind}`",
  };
  const names = TOURS.flatMap((t) => t.steps)
    .flatMap((s) => (Array.isArray(s.target) ? s.target : s.target ? [s.target] : []))
    .flatMap((sel) => {
      const m = /^\[(?:data-tour|aria-labelledby)=([\w-]+)\]$|^#([\w-]+)$/.exec(sel);
      return m ? [m[1] ?? m[2]] : [];
    });
  it.each([...new Set(names)])("finds %s in the screens", (name) => {
    const written = TEMPLATES[name] ?? `"${name}"`;
    expect(src.includes(written) || src.includes(`\`${name}\``)).toBe(true);
  });
});
