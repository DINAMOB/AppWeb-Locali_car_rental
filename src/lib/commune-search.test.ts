import { describe, expect, it } from "vitest";
import { communeLookup, communeUrls, parseCommunes } from "./commune-search";

const REUNION = [
  { nom: "Saint-Pierre", codesPostaux: ["97410", "97432"] },
  { nom: "Le Tampon", codesPostaux: ["97418", "97430"] },
  { nom: "Saint-Denis", codesPostaux: ["97400", "97490"] },
];

describe("communeLookup", () => {
  it("reads the department of a partial postcode, overseas and in Corsica too", () => {
    expect(communeLookup("postcode", "974")).toEqual({
      kind: "postcode",
      prefix: "974",
      department: "974",
    });
    expect(communeLookup("postcode", " 9741 ")).toMatchObject({ department: "974" });
    expect(communeLookup("postcode", "75011")).toMatchObject({ department: "75" });
    expect(communeLookup("postcode", "20000")).toMatchObject({ department: "2A,2B" });
  });
  it("asks nothing for too little or something else", () => {
    expect(communeLookup("postcode", "97")).toBeNull();
    expect(communeLookup("postcode", "abc")).toBeNull();
    expect(communeLookup("city", "L")).toBeNull();
    expect(communeLookup("other", "Le Tampon")).toBeNull();
  });
  it("asks one list per Corsican department", () => {
    const urls = communeUrls(communeLookup("postcode", "201")!);
    expect(urls.map((u) => u.pathname)).toEqual([
      "/departements/2A/communes",
      "/departements/2B/communes",
    ]);
  });
});

describe("parseCommunes", () => {
  it("keeps the postcodes starting with the typed digits, one line per postcode", () => {
    const lookup = communeLookup("postcode", "9741")!;
    expect(parseCommunes(REUNION, lookup).map((s) => s.label)).toEqual([
      "97410 Saint-Pierre",
      "97418 Le Tampon",
    ]);
  });
  it("puts the agency's department first for a city", () => {
    const json = [
      { nom: "Saint-Piat", codesPostaux: ["28130"] },
      { nom: "Saint-Pierre", codesPostaux: ["97410", "97432"] },
    ];
    expect(parseCommunes(json, communeLookup("city", "saint pi")!)).toEqual([
      { label: "97410 Saint-Pierre", postcode: "97410", city: "Saint-Pierre" },
      { label: "97432 Saint-Pierre", postcode: "97432", city: "Saint-Pierre" },
      { label: "28130 Saint-Piat", postcode: "28130", city: "Saint-Piat" },
    ]);
  });
  it("gives nothing for an unexpected answer", () => {
    const lookup = communeLookup("city", "Le Tam")!;
    expect(parseCommunes(null, lookup)).toEqual([]);
    expect(parseCommunes([{ nom: 3 }, { nom: "X", codesPostaux: ["abc"] }], lookup)).toEqual([]);
  });
});
