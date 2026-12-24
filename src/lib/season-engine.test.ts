import { describe, expect, it } from "vitest";
import { settle } from "./season-engine";

describe("settle (snow drift)", () => {
  it("raises the drift where the flake lands, and a little around", () => {
    const heights = new Float32Array(20);
    settle(heights, 10, 1, 50);
    expect(heights[10]).toBeGreaterThan(0);
    expect(heights[12]).toBeGreaterThan(0);
    expect(heights[2]).toBe(0);
  });

  it("never goes past the limit, and never leaves a cliff", () => {
    const heights = new Float32Array(20);
    for (let i = 0; i < 20_000; i++) settle(heights, 10, 2, 50);
    expect(Math.max(...heights)).toBeLessThanOrEqual(51);
    expect(Math.abs(heights[10] - heights[9])).toBeLessThan(4);
  });

  it("takes a flake at either edge", () => {
    const heights = new Float32Array(4);
    settle(heights, -3, 1, 50);
    settle(heights, 99, 1, 50);
    expect(heights.every(Number.isFinite)).toBe(true);
  });
});
