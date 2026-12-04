/**
 * A signature drawn with a finger, a pen or a mouse (owner request: every signature is drawn).
 * Kept as SVG path data in a fixed box, whole numbers only: "M12 30 L14 31 L18 35 M40 20 L41 22".
 * Small (a few kB), printable at any size, and safe to put back in a page once checked here: only
 * the letters M and L, digits and single spaces get through.
 */

export const DRAWING_WIDTH = 1000;
export const DRAWING_HEIGHT = 400;
/** A few strokes of a real signature stay far below this. */
export const MAX_DRAWING_LENGTH = 60_000;
/** Fewer points than this is a tap or a dot, not a signature. */
export const MIN_DRAWING_POINTS = 15;

const STROKE = String.raw`M\d{1,4} \d{1,3}(?: L\d{1,4} \d{1,3})*`;
const SHAPE = new RegExp(`^${STROKE}(?: ${STROKE})*$`);

/** The drawing as stored, or null when it is missing, malformed, out of the box or too slight. */
export function parseDrawing(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > MAX_DRAWING_LENGTH) return null;
  const drawing = raw.trim();
  if (!SHAPE.test(drawing)) return null;
  const numbers = drawing.match(/\d+/g)!.map(Number);
  for (let i = 0; i < numbers.length; i += 2) {
    if (numbers[i] > DRAWING_WIDTH || numbers[i + 1] > DRAWING_HEIGHT) return null;
  }
  return numbers.length / 2 >= MIN_DRAWING_POINTS ? drawing : null;
}

/** Path data of strokes given as points in the box (the pad), rounded to whole numbers. */
export function strokesToPath(strokes: { x: number; y: number }[][]): string {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
  return strokes
    .filter((stroke) => stroke.length > 0)
    .map((stroke) =>
      stroke
        .map(
          (p, i) =>
            `${i === 0 ? "M" : "L"}${clamp(p.x, DRAWING_WIDTH)} ${clamp(p.y, DRAWING_HEIGHT)}`,
        )
        .join(" "),
    )
    .join(" ");
}
