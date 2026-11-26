import { describe, expect, it } from "vitest";
import { addressQuery, parseAddressResults } from "./address-search";

describe("parseAddressResults", () => {
  it("keeps the street line, postcode and city of each result", () => {
    const json = {
      features: [
        {
          properties: {
            label: "5 Allée des Serpentines 97400 Saint-Denis",
            name: "5 Allée des Serpentines",
            postcode: "97400",
            city: "Saint-Denis",
          },
        },
        { properties: { label: "Saint-Denis", city: "Saint-Denis" } },
        { nope: true },
      ],
    };
    expect(parseAddressResults(json)).toEqual([
      {
        label: "5 Allée des Serpentines 97400 Saint-Denis",
        line: "5 Allée des Serpentines",
        postcode: "97400",
        city: "Saint-Denis",
      },
    ]);
  });
  it("gives nothing for an unexpected answer", () => {
    expect(parseAddressResults(null)).toEqual([]);
    expect(parseAddressResults({ features: "x" })).toEqual([]);
  });
});

describe("addressQuery", () => {
  it("needs a few characters, spaces tidied", () => {
    expect(addressQuery("  5  allée ")).toBe("5 allée");
    expect(addressQuery("5 a")).toBeNull();
    expect(addressQuery(null)).toBeNull();
    expect(addressQuery("x".repeat(201))).toBeNull();
  });
});
