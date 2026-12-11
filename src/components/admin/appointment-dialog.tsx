"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef } from "react";
import { BUTTON_PRIMARY } from "@/components/ui";
import { AppointmentForm } from "./appointment-form";

/**
 * "Add an appointment" above the vehicle calendar, the form in a popup (owner request
 * 2026-12-11: it sat folded under the calendar). Opens by itself from the planning's
 * "block dates" link (?block=1); closes once the appointment is saved.
 */
export function AppointmentDialog({
  vehicleId,
  today,
  openAtFirst = false,
}: {
  vehicleId: string;
  today: string;
  openAtFirst?: boolean;
}) {
  const t = useTranslations("Appointments");
  const dialog = useRef<HTMLDialogElement>(null);
  const close = useCallback(() => dialog.current?.close(), []);
  useEffect(() => {
    if (openAtFirst) dialog.current?.showModal();
  }, [openAtFirst]);

  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={`${BUTTON_PRIMARY} min-h-11`}
      >
        <span aria-hidden="true" className="text-lg leading-none">
          +
        </span>
        {t("add")}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="appointment-title"
        // A click on the backdrop (the dialog itself, outside its content) closes it.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="bg-background text-foreground rounded-panel shadow-raised backdrop:bg-inverse/50 m-auto w-[min(34rem,calc(100vw-2rem))] p-0"
      >
        <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
          <h2 id="appointment-title" className="text-lg font-semibold">
            {t("add")}
          </h2>
          <button
            type="button"
            onClick={close}
            className="rounded-control hover:bg-surface min-h-11 px-3 text-sm font-medium"
          >
            {t("close")}
          </button>
        </div>
        <div className="max-h-[75svh] overflow-y-auto px-5 py-4">
          <AppointmentForm vehicleId={vehicleId} today={today} onSaved={close} />
        </div>
      </dialog>
    </>
  );
}
