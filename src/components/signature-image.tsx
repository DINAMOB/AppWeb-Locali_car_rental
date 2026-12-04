import { DRAWING_HEIGHT, DRAWING_WIDTH, parseDrawing } from "@/lib/signature-drawing";

/** A drawn signature as stored (checked again before it goes into the page). */
export function SignatureImage({ drawing, label }: { drawing: string | null; label: string }) {
  const path = parseDrawing(drawing);
  if (!path) return null;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${DRAWING_WIDTH} ${DRAWING_HEIGHT}`}
      className="ml-auto block h-16 w-40"
    >
      <path
        d={path}
        fill="none"
        stroke="currentColor"
        strokeWidth={6}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
