import { describe, expect, it } from "vitest";
import {
  applyTransform,
  buildImagePdf,
  contrastLevels,
  defaultQuad,
  perspectiveTransform,
  SCAN_KINDS,
  SCAN_PERMISSION,
  SCAN_TARGET,
  straightenedSize,
  type Quad,
} from "./document-scan";

const tilted: Quad = [
  { x: 120, y: 80 },
  { x: 900, y: 140 },
  { x: 860, y: 1250 },
  { x: 60, y: 1180 },
];

describe("perspectiveTransform", () => {
  it("sends each corner of the sheet onto the page corners", () => {
    const { width, height } = straightenedSize(tilted);
    const page: Quad = [
      { x: 0, y: 0 },
      { x: width, y: 0 },
      { x: width, y: height },
      { x: 0, y: height },
    ];
    const t = perspectiveTransform(page, tilted)!;
    page.forEach((corner, i) => {
      const p = applyTransform(t, corner);
      expect(p.x).toBeCloseTo(tilted[i].x, 6);
      expect(p.y).toBeCloseTo(tilted[i].y, 6);
    });
  });

  it("refuses corners in a line", () => {
    const flat: Quad = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 2, y: 0 },
      { x: 3, y: 0 },
    ];
    expect(perspectiveTransform(defaultQuad(100, 100), flat)).toBeNull();
  });
});

describe("straightenedSize", () => {
  it("keeps the sheet's proportions and caps the longest side", () => {
    const { width, height } = straightenedSize([
      { x: 0, y: 0 },
      { x: 3000, y: 0 },
      { x: 3000, y: 4000 },
      { x: 0, y: 4000 },
    ]);
    expect(height).toBe(2000);
    expect(width).toBe(1500);
  });
});

describe("contrastLevels", () => {
  it("stretches between the darkest and the lightest 1 %", () => {
    const luma = new Array(256).fill(0);
    luma[40] = 100; // ink
    luma[200] = 900; // grey paper
    expect(contrastLevels(luma, 1000)).toEqual([40, 200]);
  });

  it("leaves a uniform page alone", () => {
    const luma = new Array(256).fill(0);
    luma[230] = 1000;
    expect(contrastLevels(luma, 1000)).toEqual([0, 255]);
  });
});

describe("buildImagePdf", () => {
  const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);
  const pdf = buildImagePdf([
    { jpeg, width: 1000, height: 1414 },
    { jpeg, width: 1414, height: 1000 },
  ]);
  const text = new TextDecoder("latin1").decode(pdf);

  it("is a PDF with one page per image", () => {
    expect(text.startsWith("%PDF-1.4")).toBe(true);
    expect(text).toContain("/Count 2");
    expect(text.match(/\/Subtype \/Image/g)).toHaveLength(2);
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);
  });

  it("has a cross-reference table pointing at each object", () => {
    const xrefAt = Number(text.match(/startxref\n(\d+)/)![1]);
    expect(text.slice(xrefAt, xrefAt + 4)).toBe("xref");
    const entries = [...text.slice(xrefAt).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) =>
      Number(m[1]),
    );
    expect(entries).toHaveLength(8); // catalog, pages, 3 per page
    entries.forEach((offset, i) => {
      expect(text.slice(offset, offset + 10)).toMatch(new RegExp(`^${i + 1} 0 obj`));
    });
  });

  it("refuses an empty document", () => {
    expect(() => buildImagePdf([])).toThrow();
  });
});

describe("scan kinds", () => {
  it("each kind has a right and a target", () => {
    for (const kind of SCAN_KINDS) {
      expect(SCAN_PERMISSION[kind]).toBeTruthy();
      expect(SCAN_TARGET[kind]).toBeTruthy();
    }
  });
});
