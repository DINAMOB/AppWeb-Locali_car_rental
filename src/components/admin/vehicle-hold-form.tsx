"use client";

import { useTranslations } from "next-intl";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { BUTTON_PRIMARY, BUTTON_SECONDARY } from "@/components/ui";
import type { AdminFormState } from "@/lib/admin-action";
import type { VehicleState } from "@/lib/vehicle-state";

/** Same colour codes as VehicleStateBadge (D42): only a cue, the label says the state. */
const DOT: Partial<Record<VehicleState, string>> = {
  available: "bg-success",
  waiting: "bg-info",
  garage: "bg-warning",
  technicalInspection: "bg-warning",
  unavailable: "bg-warning",
  outOfOrder: "bg-danger",
};

export type VehicleHoldChoice = {
  /** "IN_SERVICE" or a VehicleHold. */
  value: string;
  state: VehicleState;
  label: string;
  hint: string;
};

/**
 * What keeps the car in (D49): one button opens a dialog where the agency ticks a state and
 * saves. Labels and hints come translated from the page. "Rented" is not offered: the
 * handover says it.
 */
export function VehicleHoldForm({
  action,
  current,
  choices,
}: {
  action: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  /** The saved value ("IN_SERVICE" or a VehicleHold). */
  current: string;
  choices: VehicleHoldChoice[];
}) {
  const t = useTranslations("Admin");
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(action, {});
  const [picked, setPicked] = useState(current);

  // Saved: the page refreshes with the new badge, the dialog closes.
  useEffect(() => {
    if (state.done) dialog.current?.close();
  }, [state]);

  const open = () => {
    setPicked(current);
    dialog.current?.showModal();
  };

  return (
    <>
      <button type="button" data-tour="vehicle-hold" onClick={open} className={BUTTON_SECONDARY}>
        {t("vehicleHold.open")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="vehicle-hold-title"
        // Click on the backdrop (the dialog itself, outside its content) closes it.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="bg-background text-foreground rounded-panel shadow-raised backdrop:bg-inverse/50 m-auto w-[min(30rem,calc(100vw-2rem))] p-0"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (picked === current) return dialog.current?.close();
            // Back in service: offered to customers again, so the agency checks it is ready.
            if (picked === "IN_SERVICE" && !window.confirm(t("vehicleHold.releaseConfirm"))) {
              return;
            }
            const data = new FormData();
            data.set("hold", picked);
            startTransition(() => formAction(data));
          }}
        >
          <div className="space-y-1 border-b px-5 py-4">
            <h2 id="vehicle-hold-title" className="text-lg font-semibold">
              {t("vehicleHold.title")}
            </h2>
            <p className="text-muted text-sm">{t("vehicleHold.intro")}</p>
          </div>
          <fieldset className="max-h-[60svh] overflow-y-auto px-3 py-3">
            <legend className="sr-only">{t("vehicleHold.title")}</legend>
            {choices.map((c) => {
              const checked = picked === c.value;
              return (
                <label
                  key={c.value}
                  className={`rounded-control flex cursor-pointer items-start gap-3 border px-3 py-2.5 transition-colors ${
                    checked ? "border-accent bg-surface" : "hover:bg-surface border-transparent"
                  }`}
                >
                  <input
                    type="radio"
                    name="hold"
                    value={c.value}
                    checked={checked}
                    onChange={() => setPicked(c.value)}
                    className="accent-primary mt-1 size-4 shrink-0"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2 font-medium">
                      <span
                        aria-hidden="true"
                        className={`size-2 shrink-0 rounded-full ${DOT[c.state] ?? "bg-muted"}`}
                      />
                      {c.label}
                      {c.value === current && (
                        <span className="bg-surface text-muted rounded-full border px-2 text-xs font-normal">
                          {t("vehicleHold.current")}
                        </span>
                      )}
                    </span>
                    <span className="text-muted mt-0.5 block text-sm">{c.hint}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
          {state.error && (
            <p role="alert" className="text-danger px-5 pb-2 text-sm">
              {t(`errors.${state.error}`)}
            </p>
          )}
          <div className="flex justify-end gap-2 border-t px-5 py-3">
            <button
              type="button"
              onClick={() => dialog.current?.close()}
              className={BUTTON_SECONDARY}
            >
              {t("vehicleHold.cancel")}
            </button>
            <button
              type="submit"
              disabled={pending || picked === current}
              aria-busy={pending}
              className={BUTTON_PRIMARY}
            >
              {pending ? t("working") : t("vehicleHold.save")}
            </button>
          </div>
        </form>
      </dialog>
    </>
  );
}
