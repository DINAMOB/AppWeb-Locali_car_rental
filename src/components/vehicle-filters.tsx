"use client";

import { useState } from "react";
import {
  FUEL_TYPES,
  VEHICLE_CATEGORIES,
  type FuelType,
  type VehicleCategory,
} from "@/lib/rental-search";

type Labels = {
  fuel: string;
  category: string;
  all: string;
  fuels: Record<FuelType, string>;
  categories: Record<VehicleCategory, string>;
};

/**
 * Fuel chips, then the categories available for the chosen fuel.
 * Plain radios named fuel/category, so the GET form still submits without JS
 * (categories then follow the fuel of the current URL only).
 */
export function VehicleFilters({
  options,
  labels,
  defaultFuel = "",
  defaultCategory = "",
}: {
  options: { fuel: FuelType; category: VehicleCategory }[];
  labels: Labels;
  defaultFuel?: string;
  defaultCategory?: string;
}) {
  const [fuel, setFuel] = useState(defaultFuel);
  const [category, setCategory] = useState(defaultCategory);

  const fuels = FUEL_TYPES.filter((f) => options.some((o) => o.fuel === f));
  const categories = VEHICLE_CATEGORIES.filter((c) =>
    options.some((o) => o.category === c && (!fuel || o.fuel === fuel)),
  );

  const pickFuel = (f: string) => {
    setFuel(f);
    // Drop a category that does not exist for the new fuel.
    if (category && !options.some((o) => o.category === category && (!f || o.fuel === f))) {
      setCategory("");
    }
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
      />
      <ChipGroup
        legend={labels.category}
        name="category"
        values={categories}
        labelOf={(c) => labels.categories[c]}
        all={labels.all}
        selected={category}
        onSelect={setCategory}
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
}: {
  legend: string;
  name: string;
  values: readonly T[];
  labelOf: (value: T) => string;
  all: string;
  selected: string;
  onSelect: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-xs font-semibold tracking-widest uppercase">{legend}</legend>
      <div className="flex gap-2 overflow-x-auto pb-1">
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
            <span className="peer-checked:bg-selected peer-checked:border-selected border-field peer-focus-visible:ring-accent bg-field-background peer-checked:text-selected-foreground block min-h-11 cursor-pointer rounded-full border px-4 py-2 text-sm peer-focus-visible:ring-4">
              {v ? labelOf(v) : all}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
