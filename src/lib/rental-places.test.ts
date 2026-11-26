import { describe, expect, it } from "vitest";
import { rentalPlaces } from "./rental-places";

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
});
