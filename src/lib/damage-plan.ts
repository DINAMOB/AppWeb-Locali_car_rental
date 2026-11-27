// The damage plan: the car seen from above in the middle, its two sides unfolded left and
// right, front at the top. Each part of the car is a shape staff can click; a damage keeps the
// part and the spot clicked (Damage.part, markX, markY), in plan units.
// Pure data: used by the picker in the browser, the read-only plan and the Server Action.
//
// LEFT = driver side (seated, facing forward), drawn on the left. The right side is the left
// one mirrored (x -> DAMAGE_PLAN_WIDTH - x). If the drawing changes, keep the size: marks
// already saved are in these units (constraint Damage_mark_on_plan, migration damage_plan).

export const DAMAGE_PLAN_WIDTH = 320;
export const DAMAGE_PLAN_HEIGHT = 440;

export const CAR_PARTS = [
  "FRONT_BUMPER",
  "HOOD",
  "WINDSHIELD",
  "ROOF",
  "REAR_WINDOW",
  "TRUNK",
  "REAR_BUMPER",
  "FRONT_LEFT_FENDER",
  "FRONT_LEFT_DOOR",
  "REAR_LEFT_DOOR",
  "REAR_LEFT_QUARTER",
  "FRONT_RIGHT_FENDER",
  "FRONT_RIGHT_DOOR",
  "REAR_RIGHT_DOOR",
  "REAR_RIGHT_QUARTER",
  "LEFT_MIRROR",
  "RIGHT_MIRROR",
  "FRONT_LEFT_WHEEL",
  "FRONT_RIGHT_WHEEL",
  "REAR_LEFT_WHEEL",
  "REAR_RIGHT_WHEEL",
  "FRONT_LEFT_LIGHT",
  "FRONT_RIGHT_LIGHT",
  "REAR_LEFT_LIGHT",
  "REAR_RIGHT_LIGHT",
  "INTERIOR",
] as const;
export type CarPart = (typeof CAR_PARTS)[number];

/** Body seen from above: its outline clips the parts drawn inside it. */
export const BODY = { x: 120, y: 20, width: 80, height: 400, radius: 28 } as const;

type Shape = {
  part: CarPart;
  /** SVG path in plan units, drawn as-is or mirrored for the right side. */
  d: string;
  mirrored: boolean;
  /** Inside the body outline (clipped by it). */
  inBody: boolean;
  /** Where a damage without a clicked spot is marked. */
  center: readonly [number, number];
};

const circle = (cx: number, cy: number, r: number) =>
  `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
const ellipse = (cx: number, cy: number, rx: number, ry: number) =>
  `M${cx - rx} ${cy}a${rx} ${ry} 0 1 0 ${2 * rx} 0a${rx} ${ry} 0 1 0 ${-2 * rx} 0Z`;
const rect = (x: number, y: number, w: number, h: number) => `M${x} ${y}h${w}v${h}h${-w}Z`;

// One side, unfolded: x 20-80, wheel arches cut into the outer edge (x 20).
const LEFT_SIDE = {
  FENDER: "M20 30H80V130H20V111A26 26 0 0 0 20 59Z",
  FRONT_DOOR: rect(20, 130, 60, 90),
  REAR_DOOR: rect(20, 220, 60, 90),
  QUARTER: "M20 310H80V410H20V381A26 26 0 0 0 20 329Z",
  FRONT_WHEEL: circle(20, 85, 20),
  REAR_WHEEL: circle(20, 355, 20),
  MIRROR: "M120 148 104 155v13l16-2Z",
  FRONT_LIGHT: ellipse(136, 50, 11, 6),
  REAR_LIGHT: ellipse(136, 390, 11, 6),
};

const center = (part: CarPart, d: string, c: readonly [number, number]): Shape => ({
  part,
  d,
  mirrored: false,
  inBody: true,
  center: c,
});
const side = (
  left: CarPart,
  right: CarPart,
  d: string,
  c: readonly [number, number],
  inBody = false,
): Shape[] => [
  { part: left, d, mirrored: false, inBody, center: c },
  { part: right, d, mirrored: true, inBody, center: [DAMAGE_PLAN_WIDTH - c[0], c[1]] },
];

/**
 * Drawing order matters: a later shape is on top (windows over the roof, lights over the
 * hood and trunk), so it gets the click.
 */
export const PLAN_SHAPES: readonly Shape[] = [
  center("FRONT_BUMPER", rect(120, 20, 80, 22), [160, 31]),
  center("HOOD", rect(120, 42, 80, 98), [160, 92]),
  center("ROOF", rect(120, 140, 80, 190), [160, 238]),
  center("WINDSHIELD", "M122 140H198L188 178H132Z", [160, 159]),
  center("REAR_WINDOW", "M132 298H188L198 330H122Z", [160, 314]),
  center("TRUNK", rect(120, 330, 80, 68), [160, 362]),
  center("REAR_BUMPER", rect(120, 398, 80, 22), [160, 409]),
  ...side("FRONT_LEFT_LIGHT", "FRONT_RIGHT_LIGHT", LEFT_SIDE.FRONT_LIGHT, [136, 50], true),
  ...side("REAR_LEFT_LIGHT", "REAR_RIGHT_LIGHT", LEFT_SIDE.REAR_LIGHT, [136, 390], true),
  ...side("LEFT_MIRROR", "RIGHT_MIRROR", LEFT_SIDE.MIRROR, [111, 160]),
  ...side("FRONT_LEFT_FENDER", "FRONT_RIGHT_FENDER", LEFT_SIDE.FENDER, [62, 85]),
  ...side("FRONT_LEFT_DOOR", "FRONT_RIGHT_DOOR", LEFT_SIDE.FRONT_DOOR, [50, 175]),
  ...side("REAR_LEFT_DOOR", "REAR_RIGHT_DOOR", LEFT_SIDE.REAR_DOOR, [50, 265]),
  ...side("REAR_LEFT_QUARTER", "REAR_RIGHT_QUARTER", LEFT_SIDE.QUARTER, [62, 355]),
  ...side("FRONT_LEFT_WHEEL", "FRONT_RIGHT_WHEEL", LEFT_SIDE.FRONT_WHEEL, [20, 85]),
  ...side("REAR_LEFT_WHEEL", "REAR_RIGHT_WHEEL", LEFT_SIDE.REAR_WHEEL, [20, 355]),
];

/** Where to put the mark of a damage on the plan; null when it has no place there. */
export function damageMark(damage: {
  part: CarPart | null;
  markX: number | null;
  markY: number | null;
}): readonly [number, number] | null {
  if (!damage.part) return null;
  if (damage.markX !== null && damage.markY !== null) return [damage.markX, damage.markY];
  return PLAN_SHAPES.find((s) => s.part === damage.part)?.center ?? null;
}

/** A clicked spot, rounded to whole plan units and kept inside the plan. */
export function planPoint(x: number, y: number): [number, number] {
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, Math.round(v)));
  return [clamp(x, DAMAGE_PLAN_WIDTH), clamp(y, DAMAGE_PLAN_HEIGHT)];
}
