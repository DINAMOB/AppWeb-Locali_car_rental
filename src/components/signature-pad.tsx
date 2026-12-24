"use client";

import { useEffect, useRef, useState, type PointerEvent } from "react";
import {
  DRAWING_HEIGHT,
  DRAWING_WIDTH,
  parseDrawing,
  strokesToPath,
} from "@/lib/signature-drawing";

type Point = { x: number; y: number };

/**
 * A box to sign in with a finger, a pen or the mouse (owner request: every signature is drawn).
 * The drawing travels in the form as `name` (SVG path data, src/lib/signature-drawing.ts), checked
 * again by the server. Required: an empty or too slight drawing stops the form with `requiredMessage`,
 * shown by the browser under the box (unless `optional`). The page does not scroll while drawing (touch-action: none).
 */
export function SignaturePad({
  name = "drawing",
  label,
  hint,
  clearLabel,
  requiredMessage,
  optional = false,
  className = "",
}: {
  name?: string;
  label: string;
  hint: string;
  clearLabel: string;
  requiredMessage: string;
  /** An empty box goes through; a stray dot still does not. */
  optional?: boolean;
  /** Classes of the drawing box (height on a full-screen pad). */
  className?: string;
}) {
  const [strokes, setStrokes] = useState<Point[][]>([]);
  const drawing = useRef(false);
  const box = useRef<SVGSVGElement>(null);
  const check = useRef<HTMLInputElement>(null);
  const path = strokesToPath(strokes);
  const valid = parseDrawing(path) !== null;
  const passes = valid || (optional && strokes.length === 0);

  useEffect(() => {
    check.current?.setCustomValidity(passes ? "" : requiredMessage);
  }, [passes, requiredMessage]);

  const point = (e: PointerEvent<SVGSVGElement>): Point => {
    const r = box.current!.getBoundingClientRect();
    return {
      x: ((e.clientX - r.left) / r.width) * DRAWING_WIDTH,
      y: ((e.clientY - r.top) / r.height) * DRAWING_HEIGHT,
    };
  };

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-medium" id={`${name}-label`}>
          {label}
        </p>
        <button
          type="button"
          onClick={() => setStrokes([])}
          disabled={strokes.length === 0}
          className="text-link disabled:text-muted min-h-11 px-2 text-sm font-medium underline underline-offset-2 disabled:no-underline"
        >
          {clearLabel}
        </button>
      </div>
      <div className="relative">
        <svg
          ref={box}
          role="img"
          aria-labelledby={`${name}-label`}
          aria-describedby={`${name}-hint`}
          viewBox={`0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`}
          className={`rounded-control border-field bg-field-background block aspect-[5/2] w-full cursor-crosshair touch-none border-2 border-dashed select-none ${className}`}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drawing.current = true;
            setStrokes((s) => [...s, [point(e)]]);
          }}
          onPointerMove={(e) => {
            if (!drawing.current) return;
            const p = point(e);
            setStrokes((s) => [...s.slice(0, -1), [...s[s.length - 1], p]]);
          }}
          onPointerUp={() => (drawing.current = false)}
          onPointerCancel={() => (drawing.current = false)}
        >
          {/* The line to sign on. */}
          <line
            x1={60}
            x2={DRAWING_WIDTH - 60}
            y1={DRAWING_HEIGHT - 70}
            y2={DRAWING_HEIGHT - 70}
            className="stroke-field"
            strokeWidth={2}
          />
          <path
            d={path || undefined}
            fill="none"
            stroke="currentColor"
            strokeWidth={5}
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <input type="hidden" name={name} value={valid ? path : ""} />
        {/* Checked by the browser on submit (a hidden input never is): its message shows here. */}
        <input
          ref={check}
          tabIndex={-1}
          aria-hidden="true"
          value={valid ? "1" : ""}
          onChange={() => {}}
          className="pointer-events-none absolute bottom-0 left-4 h-px w-px opacity-0"
        />
      </div>
      <p id={`${name}-hint`} className="text-muted text-sm">
        {hint}
      </p>
    </div>
  );
}
