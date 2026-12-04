"use client";

import { useRef, type ReactNode } from "react";
import { ACTION_LINK } from "./ui";

/**
 * The rental terms frozen in a contract, behind one link (owner request: the articles no longer
 * fill the contract page). They open in a modal dialog (Escape or the button closes it). The
 * contract keeps them in full when printed: the caller renders a print-only copy as well.
 */
export function TermsDialog({
  label,
  title,
  closeLabel,
  children,
}: {
  label: string;
  title: string;
  closeLabel: string;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  return (
    <>
      <button
        type="button"
        onClick={() => dialog.current?.showModal()}
        className={`${ACTION_LINK} print:hidden`}
      >
        {label}
        <span aria-hidden="true">→</span>
      </button>
      <dialog
        ref={dialog}
        aria-label={title}
        // Click on the backdrop (the dialog itself, outside its content) closes it.
        onClick={(e) => {
          if (e.target === e.currentTarget) e.currentTarget.close();
        }}
        className="bg-background text-foreground rounded-panel shadow-raised backdrop:bg-inverse/50 m-auto max-h-[85svh] w-[min(48rem,calc(100vw-2rem))] p-0 print:hidden"
      >
        <div className="bg-background sticky top-0 z-10 flex items-center justify-between gap-4 border-b px-5 py-3">
          <p className="font-semibold">{title}</p>
          <button
            type="button"
            onClick={() => dialog.current?.close()}
            className="text-link min-h-11 px-2 text-sm font-medium underline underline-offset-2"
          >
            {closeLabel}
          </button>
        </div>
        <div className="space-y-4 px-5 py-4">{children}</div>
      </dialog>
    </>
  );
}
