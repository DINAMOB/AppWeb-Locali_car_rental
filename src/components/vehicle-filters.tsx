"use client";

import { useState } from "react";
import {
  FUEL_TYPES,
  TRANSMISSIONS,
  VEHICLE_CATEGORIES,
  type FleetOption,
  type FuelType,
  type Transmission,
  type VehicleCategory,
} from "@/lib/rental-search";

type Labels = {
  fuel: string;
  category: string;
  transmission: string;
  all: string;
  fuels: Record<FuelType, string>;
  categories: Record<VehicleCategory, string>;
  transmissions: Record<Transmission, string>;
};

/**
 * Fuel chips, then the categories available for the chosen fuel, then the gearboxes
 * available for both. Plain radios named fuel/category/transmission, so the GET form
 * still submits without JS (the lists then follow the current URL only).
 */
export function VehicleFilters({
  options,
  labels,
  compact = false,
  defaultFuel = "",
  defaultCategory = "",
  defaultTransmission = "",
}: {
  options: FleetOption[];
  labels: Labels;
  /** Sidebar: chips wrap onto several lines, and are smaller from lg (mouse, not finger). */
  compact?: boolean;
  defaultFuel?: string;
  defaultCategory?: string;
  defaultTransmission?: string;
}) {
  const [fuel, setFuel] = useState(defaultFuel);
  const [category, setCategory] = useState(defaultCategory);
  const [transmission, setTransmission] = useState(defaultTransmission);

  // "" = any value for that filter.
  const exists = (f: string, c: string, tr: string) =>
    options.some(
      (o) => (!f || o.fuel === f) && (!c || o.category === c) && (!tr || o.transmission === tr),
    );

  const fuels = FUEL_TYPES.filter((f) => exists(f, "", ""));
  const categories = VEHICLE_CATEGORIES.filter((c) => exists(fuel, c, ""));
  const transmissions = TRANSMISSIONS.filter((tr) => exists(fuel, category, tr));

  // A choice that no longer exists after changing an earlier filter falls back to "all".
  const pickFuel = (f: string) => {
    const c = category && exists(f, category, "") ? category : "";
    setFuel(f);
    setCategory(c);
    if (transmission && !exists(f, c, transmission)) setTransmission("");
  };
  const pickCategory = (c: string) => {
    setCategory(c);
    if (transmission && !exists(fuel, c, transmission)) setTransmission("");
  };

  return (
    <>
      <ChipGroup
        legend={labels.fuel}
        name="fuel"
        values={fuels}
        labelOf={(f) => labels.fuels[f]}
        all={labels.all}
        selected={fuel}
        onSelect={pickFuel}
        compact={compact}
      />
      <ChipGroup
        legend={labels.category}
        name="category"
        values={categories}
        labelOf={(c) => labels.categories[c]}
        all={labels.all}
        selected={category}
        onSelect={pickCategory}
        compact={compact}
      />
      <ChipGroup
        legend={labels.transmission}
        name="transmission"
        values={transmissions}
        labelOf={(tr) => labels.transmissions[tr]}
        all={labels.all}
        selected={transmission}
        onSelect={setTransmission}
        compact={compact}
      />
    </>
  );
}

function ChipGroup<T extends string>({
  legend,
  name,
  values,
  labelOf,
  all,
  selected,
  onSelect,
  compact,
}: {
  legend: string;
  name: string;
  values: readonly T[];
  labelOf: (value: T) => string;
  all: string;
  selected: string;
  onSelect: (value: string) => void;
  compact: boolean;
}) {
  return (
    <fieldset>
      <legend
        className={`text-muted mb-2 text-xs font-medium tracking-[0.14em] uppercase ${compact ? "lg:mb-1.5" : ""}`}
      >
        {legend}
      </legend>
      <div
        className={compact ? "flex flex-wrap gap-2 lg:gap-1.5" : "flex gap-2 overflow-x-auto pb-1"}
      >
        {["" as const, ...values].map((v) => (
          <label key={v || "all"} className="shrink-0">
            <input
              type="radio"
              name={name}
              value={v}
              checked={selected === v}
              onChange={() => onSelect(v)}
              className="peer sr-only"
            />
            <span
              className={`peer-checked:bg-selected peer-checked:border-selected border-field peer-focus-visible:ring-accent bg-field-background peer-checked:text-selected-foreground hover:border-foreground flex min-h-11 cursor-pointer items-center rounded-full border px-4 text-xs font-medium tracking-[0.08em] uppercase transition-colors peer-focus-visible:ring-2 ${compact ? "lg:min-h-8 lg:px-3" : ""}`}
            >
              {v ? labelOf(v) : all}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
