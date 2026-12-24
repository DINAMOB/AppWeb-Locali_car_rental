"use client";

import { useTranslations } from "next-intl";
import {
  startTransition,
  useActionState,
  useEffect,
  useId,
  useRef,
  useState,
  type ReactNode,
} from "react";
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
 * What keeps the car in (D49), and whether the site shows it: a button opens a dialog where the
 * agency ticks a state and saves. Labels and hints come translated from the page. "Rented" is
 * not offered: the handover says it. `trigger`: the state badge itself opens the dialog (owner
 * request 2026-12-24: tapping "Unavailable" only showed a tooltip).
 */
export function VehicleHoldForm({
  action,
  current,
  visible,
  choices,
  trigger,
  triggerLabel,
  running,
  rented,
}: {
  action: (state: AdminFormState, formData: FormData) => Promise<AdminFormState>;
  /** The saved value ("IN_SERVICE" or a VehicleHold). */
  current: string;
  /** Vehicle.active: shown on the site. */
  visible: boolean;
  choices: VehicleHoldChoice[];
  trigger?: ReactNode;
  /** Read by screen readers on the badge trigger, e.g. "Unavailable, change the state". */
  triggerLabel?: string;
  /** Appointment under way (it shows on the badge before the state): id and translated summary. */
  running?: { id: string; text: string };
  /** Out with a customer: translated summary. The badge says "Rented" whatever the state. */
  rented?: string;
}) {
  const t = useTranslations("Admin");
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(action, {});
  const [picked, setPicked] = useState(current);
  const [shown, setShown] = useState(visible);
  const [endNow, setEndNow] = useState(false);
  const unchanged = picked === current && shown === visible && !endNow;

  // Saved: the page refreshes with the new badge, the dialog closes.
  useEffect(() => {
    if (state.done) dialog.current?.close();
  }, [state]);

  const open = () => {
    setPicked(current);
    setShown(visible);
    setEndNow(false);
    dialog.current?.showModal();
  };

  return (
    <>
      {trigger ? (
        <button
          type="button"
          onClick={open}
          aria-label={triggerLabel}
          aria-haspopup="dialog"
          // Above a row's stretched link (lists): the badge opens the dialog, not the car.
          className="rounded-control relative z-10 max-md:min-h-11"
        >
          {trigger}
        </button>
      ) : (
        <button type="button" data-tour="vehicle-hold" onClick={open} className={BUTTON_SECONDARY}>
          {t("vehicleHold.open")}
        </button>
      )}
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // Click on the backdrop (the dialog itself, outside its content) closes it.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="bg-background text-foreground rounded-panel shadow-raised backdrop:bg-inverse/50 m-auto w-[min(30rem,calc(100vw-2rem))] p-0"
      >
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (unchanged) return dialog.current?.close();
            // Back in service: offered to customers again, so the agency checks it is ready.
            if (
              picked !== current &&
              picked === "IN_SERVICE" &&
              !window.confirm(t("vehicleHold.releaseConfirm"))
            ) {
              return;
            }
            const data = new FormData();
            if (picked !== current) data.set("hold", picked);
            if (shown !== visible) data.set("visible", shown ? "on" : "off");
            if (endNow && running) data.set("endAppointment", running.id);
            startTransition(() => formAction(data));
          }}
        >
          <div className="space-y-1 border-b px-5 py-4">
            <h2 id={titleId} className="text-lg font-semibold">
              {t("vehicleHold.title")}
            </h2>
            <p className="text-muted text-sm">{t("vehicleHold.intro")}</p>
          </div>
          {/* Without this the badge kept "Unavailable" whatever was saved (owner report
              2026-12-24): a running appointment shows before the state. */}
          {/* The badge said "Rented" and the dialog "Available, current" (owner report
              2026-12-24): the rental wins on the badge, the state counts after the return. */}
          {rented && (
            <p className="border-info bg-info/10 rounded-control mx-3 mt-3 border px-3 py-2.5 text-sm">
              {rented}
            </p>
          )}
          {running && (
            <div className="border-warning bg-warning/10 rounded-control mx-3 mt-3 space-y-2 border px-3 py-2.5 text-sm">
              <p>{t("vehicleHold.appointmentRunning", { appointment: running.text })}</p>
              <label className="flex cursor-pointer items-start gap-3 font-medium">
                <input
                  type="checkbox"
                  checked={endNow}
                  onChange={(e) => setEndNow(e.target.checked)}
                  className="accent-primary mt-1 size-4 shrink-0"
                />
                {t("vehicleHold.endAppointment")}
              </label>
            </div>
          )}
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
                    onChange={() => {
                      setPicked(c.value);
                      // "Available" while an appointment runs: it must end, or nothing shows.
                      if (c.value === "IN_SERVICE" && running) setEndNow(true);
                    }}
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
                        <span className="bg-surface text-muted rounded-full border px-2 text-sm font-normal">
                          {rented ? t("vehicleHold.afterReturn") : t("vehicleHold.current")}
                        </span>
                      )}
                    </span>
                    <span className="text-muted mt-0.5 block text-sm">{c.hint}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>
          <label className="flex cursor-pointer items-start gap-3 border-t px-6 py-3">
            <input
              type="checkbox"
              checked={shown}
              onChange={(e) => setShown(e.target.checked)}
              className="accent-primary mt-1 size-4 shrink-0"
            />
            <span className="min-w-0 flex-1">
              <span className="block font-medium">{t("vehicleHold.visible")}</span>
              <span className="text-muted mt-0.5 block text-sm">
                {t("vehicleHold.visibleHint")}
              </span>
            </span>
          </label>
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
              disabled={pending || unchanged}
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
