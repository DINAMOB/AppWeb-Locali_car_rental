import { describe, expect, it } from "vitest";
import { lateParts } from "./late";

const due = new Date("2026-12-17T14:00:00Z");
const after = (minutes: number) => new Date(due.getTime() + minutes * 60_000);

describe("lateParts", () => {
  it("counts minutes, then hours, then days", () => {
    expect(lateParts(due, after(25))).toEqual({ unit: "minutes", count: 25 });
    expect(lateParts(due, after(15 * 60 + 12))).toEqual({ unit: "hours", count: 15 });
    expect(lateParts(due, after(47 * 60))).toEqual({ unit: "hours", count: 47 });
    expect(lateParts(due, after(5 * 24 * 60))).toEqual({ unit: "days", count: 5 });
  });

  it("never says zero", () => {
    expect(lateParts(due, due)).toEqual({ unit: "minutes", count: 1 });
  });
});
