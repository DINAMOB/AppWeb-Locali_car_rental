import { describe, expect, it } from "vitest";
import { isValidUnsubscribeToken, unsubscribeToken } from "./unsubscribe-token";

const SECRET = "a-secret-long-enough-for-the-test-only";
const USER = "00000000-0000-4000-8000-000000000001";

describe("unsubscribe token", () => {
  it("accepts the token of this user", () => {
    expect(isValidUnsubscribeToken(USER, unsubscribeToken(USER, SECRET), SECRET)).toBe(true);
  });
  it("refuses the token of another user", () => {
    const other = unsubscribeToken("00000000-0000-4000-8000-000000000002", SECRET);
    expect(isValidUnsubscribeToken(USER, other, SECRET)).toBe(false);
  });
  it("refuses a token signed with another secret", () => {
    const forged = unsubscribeToken(USER, "another-secret-long-enough-for-the-test");
    expect(isValidUnsubscribeToken(USER, forged, SECRET)).toBe(false);
  });
  it("refuses garbage, whatever its length", () => {
    expect(isValidUnsubscribeToken(USER, "", SECRET)).toBe(false);
    expect(isValidUnsubscribeToken(USER, "abc", SECRET)).toBe(false);
  });
});
