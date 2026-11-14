import { describe, expect, it } from "vitest";
import { agencyPlace, mapEmbedUrl, routeLinks } from "./agency";

const place = { latitude: -21.0547, longitude: 55.2236 };

describe("agencyPlace", () => {
  it("needs both coordinates", () => {
    expect(agencyPlace({ address: "x", latitude: null, longitude: 55 })).toBeNull();
    expect(agencyPlace({ address: null, ...place })).toEqual(place);
  });
});

describe("mapEmbedUrl", () => {
  it("centres the box and the marker on the agency", () => {
    const url = mapEmbedUrl(place);
    expect(url).toMatch(/^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=/);
    expect(url).toContain("bbox=55.21760%2C-21.05890%2C55.22960%2C-21.05050");
    expect(url).toContain("marker=-21.0547%2C55.2236");
  });
});

describe("routeLinks", () => {
  it("points every app at the agency", () => {
    const links = routeLinks(place);
    expect(links.googleMaps).toContain("destination=-21.0547,55.2236");
    expect(links.waze).toContain("ll=-21.0547,55.2236");
  });
});
