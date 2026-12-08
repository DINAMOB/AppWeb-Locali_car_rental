import { describe, expect, it } from "vitest";
import { phoneSearchDigits } from "./phone-search";

describe("phoneSearchDigits", () => {
  it("drops spaces, leading zeros and the Réunion code", () => {
    expect(phoneSearchDigits("0692 11 22 33")).toBe("692112233");
    expect(phoneSearchDigits("+262 692 11 22 33")).toBe("692112233");
    expect(phoneSearchDigits("00262692112233")).toBe("692112233");
  });
  it("ignores a name or too few digits", () => {
    expect(phoneSearchDigits("Dupont")).toBeNull();
    expect(phoneSearchDigits("069")).toBeNull();
  });
});
