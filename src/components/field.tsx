import type { ReactNode } from "react";
import { FIELD, FIELD_LABEL } from "@/components/ui";

/**
 * A form field: the label written inside the frame, a star when the control is required, red
 * when the browser or the server refuses it (globals.css `.field`). The control inside takes
 * FIELD_CONTROL (inputs, selects) or FIELD_PICKER (DateField). The hint sits under the frame.
 */
export function Field({
  label,
  hint,
  hintId,
  id,
  className = "",
  children,
}: {
  label: ReactNode;
  hint?: ReactNode;
  /** Id of the hint, for the control's aria-describedby. */
  hintId?: string;
  /** Anchor of the field, for a link that points at it. */
  id?: string;
  /** Classes of the wrapper (width, grid span). */
  className?: string;
  children: ReactNode;
}) {
  return (
    <div id={id} className={`min-w-0 ${id ? "scroll-mt-24" : ""} ${className}`}>
      <label className={FIELD}>
        <span className={FIELD_LABEL}>{label}</span>
        {children}
      </label>
      {hint && (
        <p id={hintId} className="text-muted mt-1 text-sm">
          {hint}
        </p>
      )}
    </div>
  );
}
