import { describe, expect, it } from "vitest";
import { calendarFeedToken, isValidCalendarFeedToken } from "./calendar-token";

const SECRET = "x".repeat(32);

describe("calendar feed token", () => {
  it("accepts its own token and nothing else", () => {
    expect(isValidCalendarFeedToken(calendarFeedToken(SECRET), SECRET)).toBe(true);
    expect(isValidCalendarFeedToken("nope", SECRET)).toBe(false);
    expect(isValidCalendarFeedToken(calendarFeedToken("y".repeat(32)), SECRET)).toBe(false);
  });
});
