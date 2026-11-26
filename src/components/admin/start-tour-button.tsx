"use client";

import { useTranslations } from "next-intl";
import { BUTTON_PRIMARY } from "@/components/ui";
import { useRouter } from "@/i18n/navigation";
import { stepHref, TOURS } from "@/lib/admin-tours";
import { writeTour } from "./tour-guide";

/** Starts a tour at its first step the staff member may open (`steps`, from the server). */
export function StartTourButton({ tour, steps }: { tour: string; steps: number[] }) {
  const t = useTranslations("Tutorial");
  const router = useRouter();
  const first = TOURS.find((x) => x.id === tour)?.steps[steps[0]];
  return (
    <button
      type="button"
      onClick={() => {
        writeTour({ tour, steps, at: 0, nav: true });
        // A first step on "any booking" waits on the list; a fixed page opens directly.
        router.push(first ? (stepHref(first) ?? "/admin/bookings") : "/admin");
      }}
      className={BUTTON_PRIMARY}
    >
      {t("start")}
    </button>
  );
}
