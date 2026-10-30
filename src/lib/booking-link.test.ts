import { describe, expect, it } from "vitest";
import { periodQuery } from "./booking-link";

describe("periodQuery", () => {
  it("keeps the period and drops the filters", () => {
    expect(
      periodQuery({
        start: "2026-11-02",
        startTime: "09:30",
        end: "2026-11-05",
        endTime: "18:00",
        fuel: "ELECTRIC",
      }),
    ).toEqual({ start: "2026-11-02", startTime: "09:30", end: "2026-11-05", endTime: "18:00" });
  });

  it("takes the first of repeated values and skips empty ones", () => {
    expect(
      periodQuery({ start: ["2026-11-02", "2027-01-01"], end: "", endTime: undefined }),
    ).toEqual({ start: "2026-11-02" });
  });
});
