"use client";

import type { ComponentProps } from "react";

/**
 * Date/time input whose native picker opens on a click anywhere in the field,
 * not only on the small browser icon. Typing still works; without JS it is a plain input.
 */
export function PickerInput({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      {...props}
      className={`cursor-pointer ${className ?? ""}`}
      onClick={(e) => {
        try {
          e.currentTarget.showPicker();
        } catch {
          // Unsupported browser or already open: the default behaviour remains.
        }
      }}
    />
  );
}
