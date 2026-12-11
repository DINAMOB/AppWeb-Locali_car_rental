import { describe, expect, it } from "vitest";
import { discountFormFields, EMPTY, presetDraft } from "./discount-draft";

describe("discountFormFields", () => {
  it("posts no limit for any length, every customer, always", () => {
    expect(discountFormFields({ ...EMPTY, percent: "10" }, "Name")).toEqual({
      name: "Name",
      percent: "10",
      scope: "all",
      clientEmail: "",
      minDays: "1",
      maxDays: "",
      from: "",
      to: "",
      code: "",
    });
  });

  it("turns each length answer into minimum and maximum days", () => {
    const fields = (duration: (typeof EMPTY)["duration"]) =>
      discountFormFields({ ...EMPTY, duration, min: "5", max: "9" }, "");
    expect(fields("from")).toMatchObject({ minDays: "5", maxDays: "" });
    expect(fields("upTo")).toMatchObject({ minDays: "1", maxDays: "5" });
    expect(fields("exact")).toMatchObject({ minDays: "5", maxDays: "5" });
    expect(fields("between")).toMatchObject({ minDays: "5", maxDays: "9" });
  });

  it("sends the email, dates and code only with the answer that asks for them", () => {
    const draft = { ...EMPTY, email: "a@b.c", from: "2027-01-01", to: "2027-01-31", code: "SUN" };
    expect(discountFormFields(draft, "")).toMatchObject({ clientEmail: "", from: "", code: "" });
    expect(
      discountFormFields({ ...draft, who: "one", period: "dates", trigger: "code" }, ""),
    ).toMatchObject({ clientEmail: "a@b.c", from: "2027-01-01", to: "2027-01-31", code: "SUN" });
  });

  it("a typical offer for long rentals starts at 7 days", () => {
    expect(discountFormFields(presetDraft("long"), "")).toMatchObject({
      percent: "10",
      minDays: "7",
    });
  });
});
