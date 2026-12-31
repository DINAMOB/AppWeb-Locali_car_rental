"use client";

import { useTranslations } from "next-intl";
import { useId, useRef } from "react";
import { LineIcon, type LineIconName } from "@/components/line-icon";
import { Link } from "@/i18n/navigation";
import type { AgendaVehicle } from "@/lib/agenda";
import { Plate } from "./agenda-parts";

/**
 * A rental of the dashboard (owner request 2026-12-31): the car's name opens a small window with
 * the car, the contract and the extension; its title opens the booking file, where the return is
 * recorded. The button is stretched over the nearest `relative` parent, so the whole card opens
 * it: other links of the card need `relative z-10`. Never inside a <p> (it holds a <dialog>).
 */
export function BookingPopup({
  bookingId,
  reference,
  vehicle,
  fleet,
  extendable,
  className = "",
}: {
  bookingId: string;
  reference: string;
  vehicle: AgendaVehicle;
  /** May open the vehicle page (FLEET): else no link to it (404). */
  fleet: boolean;
  /** The car is out: its return may be put back. */
  extendable: boolean;
  className?: string;
}) {
  const t = useTranslations("Admin.bookingPopup");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const file = `/admin/bookings/${bookingId}`;
  const name = `${vehicle.brand} ${vehicle.model}`;
  // The page left behind may be kept as it is: closed, so that coming back does not show it open.
  const close = () => dialog.current?.close();
  const choices: { href: string; icon: LineIconName; label: string }[] = [
    ...(fleet
      ? [{ href: `/admin/vehicles/${vehicle.id}`, icon: "car" as const, label: t("vehicle") }]
      : []),
    { href: `${file}/contract`, icon: "document", label: t("contract") },
    ...(extendable
      ? [{ href: `${file}#extensions`, icon: "extend" as const, label: t("extension") }]
      : []),
  ];
  return (
    <>
      <button
        type="button"
        aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}
        className={`text-left font-semibold after:absolute after:inset-0 ${className}`}
      >
        {name}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby={titleId}
        // Click on the backdrop (the dialog itself, outside its content) closes it.
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
        className="bg-background text-foreground rounded-panel shadow-raised backdrop:bg-inverse/50 m-auto w-[min(24rem,calc(100vw-2rem))] p-0 text-base font-normal"
      >
        <div className="flex items-start justify-between gap-3 border-b py-3 pr-2 pl-5">
          <div className="min-w-0">
            <h2 id={titleId} className="flex flex-wrap items-center gap-x-3 gap-y-1 font-semibold">
              {name}
              <Plate>{vehicle.plate}</Plate>
            </h2>
            <Link
              href={file}
              onClick={close}
              className="text-link inline-flex min-h-11 items-center gap-1 text-sm underline"
            >
              {t("file", { reference })}
            </Link>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label={t("close")}
            className="rounded-control hover:bg-surface grid size-11 shrink-0 place-items-center"
          >
            <LineIcon name="close" className="size-5" />
          </button>
        </div>
        <ul className="divide-y">
          {choices.map((c) => (
            <li key={c.href}>
              <Link
                href={c.href}
                onClick={close}
                className="hover:bg-surface flex min-h-14 items-center gap-3 px-5 font-medium"
              >
                <LineIcon name={c.icon} />
                <span className="flex-1">{c.label}</span>
                <LineIcon name="chevronRight" className="text-muted size-5" />
              </Link>
            </li>
          ))}
        </ul>
      </dialog>
    </>
  );
}
