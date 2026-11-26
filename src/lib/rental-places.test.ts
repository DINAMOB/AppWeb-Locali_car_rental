import { describe, expect, it } from "vitest";
import { readPlaces, rentalPlaces } from "./rental-places";

const amendment = (number: number, pickupPlace: string | null, returnPlace: string | null) => ({
  number,
  content: { additionalDriver: null, pickupPlace, returnPlace, clause: null },
});

describe("rentalPlaces", () => {
  it("is the agency without any amendment", () => {
    expect(rentalPlaces([], "5 allée des Serpentines")).toEqual({
      pickup: "5 allée des Serpentines",
      dropoff: "5 allée des Serpentines",
    });
  });

  it("takes the latest amendment that sets a place, each place on its own", () => {
    const places = rentalPlaces(
      [amendment(2, null, "Aéroport Roland-Garros"), amendment(1, "Hôtel Le Récif", "Gare")],
      "Agence",
    );
    expect(places).toEqual({ pickup: "Hôtel Le Récif", dropoff: "Aéroport Roland-Garros" });
  });

  it("ignores an unreadable amendment", () => {
    expect(rentalPlaces([{ number: 1, content: { nope: true } }], null)).toEqual({
      pickup: null,
      dropoff: null,
    });
  });

  it("starts from the places typed at creation", () => {
    expect(
      rentalPlaces([amendment(1, null, "Gare")], { pickup: "Hôtel Le Récif", dropoff: "Agence" }),
    ).toEqual({ pickup: "Hôtel Le Récif", dropoff: "Gare" });
  });
});

describe("readPlaces", () => {
  it("keeps what was typed, empty meaning the agency", () => {
    expect(readPlaces(" Hôtel Le Récif ", "")).toEqual({ pickup: "Hôtel Le Récif", dropoff: null });
    expect(readPlaces("", "  ")).toBeNull();
    expect(readPlaces(undefined, undefined)).toBeNull();
  });
});
