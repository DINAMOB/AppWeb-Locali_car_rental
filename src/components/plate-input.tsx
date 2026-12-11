"use client";

import type { ComponentProps } from "react";
import { normalizePlate } from "@/lib/vehicle-form";

/**
 * Plate field: on leaving it, the plate is shown as it will be saved ("ab123cd" -> "AB-123-CD").
 * Same rule as the server (normalizePlate); a value it refuses is left as typed.
 */
export function PlateInput(props: Omit<ComponentProps<"input">, "onBlur">) {
  return (
    <input
      {...props}
      onBlur={(e) => {
        const plate = normalizePlate(e.currentTarget.value);
        if (plate) e.currentTarget.value = plate;
      }}
    />
  );
}
