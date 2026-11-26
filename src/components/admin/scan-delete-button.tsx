"use client";

import { useTranslations } from "next-intl";
import { useActionState } from "react";
import type { ScanActionState } from "@/app/[locale]/admin/scans/actions";

/** Deletes a scan made by mistake, after the browser's confirmation (decision D10). */
export function ScanDeleteButton({ action }: { action: () => Promise<ScanActionState> }) {
  const t = useTranslations("Scans");
  const [state, run, pending] = useActionState<ScanActionState>(() => action(), {});
  return (
    <form
      action={run}
      onSubmit={(e) => {
        if (!window.confirm(t("deleteConfirm"))) e.preventDefault();
      }}
      className="inline-flex flex-wrap items-center gap-2"
    >
      <button
        type="submit"
        disabled={pending}
        aria-busy={pending}
        className="text-danger min-h-11 px-2 text-sm underline disabled:cursor-wait"
      >
        {pending ? t("deleting") : t("delete")}
      </button>
      {state.error && (
        <span role="alert" className="text-danger text-sm">
          {t(`errors.${state.error}`)}
        </span>
      )}
    </form>
  );
}
