import { describe, expect, it } from "vitest";
import { normalizeFlightNumber, parseBookingExtras } from "./booking-extras";

const form = (entries: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(entries)) f.set(k, v);
  return f;
};

describe("booking extras", () => {
  it("normalizes the flight number", () => {
    expect(normalizeFlightNumber(" af 652 ")).toBe("AF652");
    expect(normalizeFlightNumber("UU-975")).toBe("UU975");
    expect(normalizeFlightNumber("")).toBeNull();
    expect(normalizeFlightNumber("U2 1234")).toBe("U21234");
    expect(normalizeFlightNumber("TX4")).toBe("TX4");
    expect(normalizeFlightNumber("vol de Paris")).toBe("invalid");
    expect(normalizeFlightNumber("ABC")).toBe("invalid");
    expect(normalizeFlightNumber("12345678")).toBe("invalid");
    expect(normalizeFlightNumber("AF12345")).toBe("invalid");
  });
  it("keeps an optional note and refuses a novel", () => {
    expect(parseBookingExtras(form({}))).toEqual({ flightNumber: null, customerNote: null });
    expect(parseBookingExtras(form({ customerNote: "  Siège bébé  " }))).toEqual({
      flightNumber: null,
      customerNote: "Siège bébé",
    });
    expect(parseBookingExtras(form({ customerNote: "x".repeat(501) }))).toEqual({
      error: "invalidExtras",
    });
  });
});
