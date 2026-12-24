import { useId, type MouseEvent } from "react";
import {
  BODY,
  DAMAGE_PLAN_HEIGHT,
  DAMAGE_PLAN_WIDTH,
  PLAN_SHAPES,
  planPoint,
  type CarPart,
} from "@/lib/damage-plan";
import type { DamageSeverity } from "@/lib/fleet-care";

// The car from above, sides unfolded (src/lib/damage-plan.ts). Drawing only: the read-only
// plan (views.tsx) and the picker (forms.tsx) give it its marks and, for the picker, onPick.
// Colours are theme tokens, so the plan follows light and dark mode.

export type PlanMark = {
  x: number;
  y: number;
  /** Number shown in the mark, the same as in the list beside the plan. */
  n?: number;
  severity?: DamageSeverity;
  /** Just found: in red, beside those already known. */
  fresh?: boolean;
};

const MIRROR = `matrix(-1 0 0 1 ${DAMAGE_PLAN_WIDTH} 0)`;

export function DamagePlan({
  label,
  marks = [],
  damaged = [],
  active = null,
  onPick,
}: {
  /** Accessible name of the drawing. */
  label: string;
  marks?: PlanMark[];
  /** Parts tinted as damaged. */
  damaged?: CarPart[];
  /** Part picked in the form. */
  active?: CarPart | null;
  onPick?: (part: CarPart, x: number, y: number) => void;
}) {
  const clip = useId();

  function pick(e: MouseEvent<SVGSVGElement>) {
    if (!onPick) return;
    const shape = (e.target as Element).closest("[data-part]");
    const matrix = e.currentTarget.getScreenCTM();
    if (!shape || !matrix) return;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
    const [x, y] = planPoint(p.x, p.y);
    onPick(shape.getAttribute("data-part") as CarPart, x, y);
  }

  const fill = (part: CarPart) =>
    part === active
      ? "fill-accent/40 stroke-foreground"
      : damaged.includes(part)
        ? "fill-danger/20 stroke-field"
        : `fill-background stroke-field ${onPick ? "hover:fill-surface" : ""}`;

  const shapes = (inBody: boolean) =>
    PLAN_SHAPES.filter((s) => s.inBody === inBody).map((s) => (
      <path
        key={s.part}
        d={s.d}
        data-part={s.part}
        transform={s.mirrored ? MIRROR : undefined}
        className={`${fill(s.part)} ${onPick ? "cursor-pointer" : ""}`}
        strokeWidth={1.5}
      />
    ));

  return (
    <svg
      viewBox={`-4 -4 ${DAMAGE_PLAN_WIDTH + 8} ${DAMAGE_PLAN_HEIGHT + 8}`}
      role="img"
      aria-label={label}
      onClick={onPick ? pick : undefined}
      className="h-auto w-full touch-manipulation select-none"
    >
      <defs>
        <clipPath id={clip}>
          <rect x={BODY.x} y={BODY.y} width={BODY.width} height={BODY.height} rx={BODY.radius} />
        </clipPath>
      </defs>
      {shapes(false)}
      <g clipPath={`url(#${clip})`}>{shapes(true)}</g>
      <rect
        x={BODY.x}
        y={BODY.y}
        width={BODY.width}
        height={BODY.height}
        rx={BODY.radius}
        className="stroke-foreground pointer-events-none fill-none"
        strokeWidth={2}
      />
      {marks.map((m, i) => (
        <g key={i} className="pointer-events-none">
          <circle
            cx={m.x}
            cy={m.y}
            r={m.n === undefined ? 6 : 10}
            className={
              (m.fresh ?? m.severity === "MAJOR")
                ? "fill-danger stroke-background"
                : "fill-selected stroke-background"
            }
            strokeWidth={2}
          />
          {m.n !== undefined && (
            <text
              x={m.x}
              y={m.y}
              dy="0.35em"
              textAnchor="middle"
              fontSize={11}
              fontWeight={700}
              className={
                (m.fresh ?? m.severity === "MAJOR")
                  ? "fill-danger-foreground"
                  : "fill-selected-foreground"
              }
            >
              {m.n}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
