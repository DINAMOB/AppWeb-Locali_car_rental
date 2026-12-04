import { describe, expect, it } from "vitest";
import { MIN_DRAWING_POINTS, parseDrawing, strokesToPath } from "./signature-drawing";

const line = (n: number, y = 100) =>
  Array.from({ length: n }, (_, i) => ({ x: 10 + i * 10, y: y + (i % 3) }));

describe("parseDrawing", () => {
  it("keeps a drawing made by the pad", () => {
    const path = strokesToPath([line(10), line(10, 200)]);
    expect(parseDrawing(path)).toBe(path);
  });

  it("refuses a tap or a dot", () => {
    expect(parseDrawing(strokesToPath([line(MIN_DRAWING_POINTS - 1)]))).toBeNull();
  });

  it("refuses anything but M, L and whole numbers", () => {
    const ok = strokesToPath([line(20)]);
    expect(parseDrawing(`${ok} Z`)).toBeNull();
    expect(parseDrawing(ok.replace("L", "C"))).toBeNull();
    expect(parseDrawing(`${ok}"/><script>`)).toBeNull();
    expect(parseDrawing(ok.replace(" ", "  "))).toBeNull();
    expect(parseDrawing(null)).toBeNull();
    expect(parseDrawing("")).toBeNull();
  });

  it("refuses points out of the box", () => {
    expect(parseDrawing(`${strokesToPath([line(20)])} M1001 10 L10 10`)).toBeNull();
    expect(parseDrawing(`${strokesToPath([line(20)])} M10 401 L10 10`)).toBeNull();
  });
});

describe("strokesToPath", () => {
  it("rounds and keeps points inside the box", () => {
    expect(
      strokesToPath([
        [
          { x: -5, y: 12.6 },
          { x: 2000, y: 999 },
        ],
      ]),
    ).toBe("M0 13 L1000 400");
  });
});
