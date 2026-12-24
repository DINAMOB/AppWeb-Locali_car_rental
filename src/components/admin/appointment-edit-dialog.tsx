"use client";

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef } from "react";
import { useRouter } from "@/i18n/navigation";
import type { AdminFormState } from "@/lib/admin-action";
import { ActionButton } from "./action-button";
import { AppointmentForm, type AppointmentValues } from "./appointment-form";

/**
 * Changes or deletes one appointment (owner request 2026-12-24: an "Unavailable" left too long
 * blocked every booking). Opened by a click on its bar in the vehicle calendar or "Change" in
 * the list (?appointment=…); closing goes back to the calendar without it.
 */
export function AppointmentEditDialog({
  vehicleId,
  today,
  values,
  back,
  deleteAction,
}: {
  vehicleId: string;
  today: string;
  values: AppointmentValues;
  /** The calendar address without the appointment. */
  back: string;
  deleteAction: () => Promise<AdminFormState>;
}) {
  const t = useTranslations("Appointments");
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const leave = useCallback(() => router.replace(back, { scroll: false }), [router, back]);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby="appointment-edit-title"
      onClose={leave}
      onClick={(e) => {
        if (e.target === e.currentTarget) e.currentTarget.close();
      }}
      className="bg-background text-foreground rounded-panel shadow-raised backdrop:bg-inverse/50 m-auto w-[min(34rem,calc(100vw-2rem))] p-0"
    >
      <div className="flex items-center justify-between gap-3 border-b px-5 py-3">
        <h2 id="appointment-edit-title" className="text-lg font-semibold">
          {t("edit")}
        </h2>
        <button
          type="button"
          onClick={() => dialog.current?.close()}
          className="rounded-control hover:bg-surface min-h-11 px-3 text-sm font-medium"
        >
          {t("close")}
        </button>
      </div>
      <div className="max-h-[75svh] space-y-5 overflow-y-auto px-5 py-4">
        <AppointmentForm
          vehicleId={vehicleId}
          today={today}
          values={values}
          onSaved={() => dialog.current?.close()}
        />
        <div className="border-t pt-4">
          <ActionButton
            variant="danger"
            label={t("delete")}
            confirm={t("deleteConfirm")}
            action={deleteAction}
          />
        </div>
      </div>
    </dialog>
  );
}
