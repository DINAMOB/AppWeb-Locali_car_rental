import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { LineIcon } from "@/components/line-icon";
import { BUTTON_PRIMARY } from "@/components/ui";
import { directionsLink } from "@/lib/agency";
import { RENTAL_POLICY } from "@/lib/rental-policy";
import { getLegalInfo } from "@/server/legal-documents";

type AgencyTranslator = Awaited<ReturnType<typeof getTranslations<"Agency">>>;

/** "Every day, 7 a.m. to 7 p.m.": outside these hours a booking waits for the agency (D62). */
export function agencyHours(t: AgencyTranslator): ReactNode {
  return t("hours", { from: RENTAL_POLICY.nightEndHour, to: RENTAL_POLICY.nightStartHour });
}

/** AgencyContact with the number the agency saved. Reads the database: wrap it in <Suspense>. */
export async function AgencyContactLive(props: { shortCall?: boolean }) {
  await connection();
  const { phone } = await getLegalInfo();
  return <AgencyContact phone={phone} {...props} />;
}

/** Two buttons on an ink band: the way to the agency, and its phone number. */
export async function AgencyContact({
  phone,
  shortCall = false,
}: {
  phone: string | null;
  /** Narrow card: "Call" on a phone, the number from md up. */
  shortCall?: boolean;
}) {
  const t = await getTranslations("Agency");
  const directions = directionsLink();
  return (
    <div className="flex flex-wrap gap-3">
      {directions && (
        <a
          href={directions}
          target="_blank"
          rel="noopener noreferrer"
          className={`${BUTTON_PRIMARY} max-sm:flex-1`}
        >
          <LineIcon name="route" className="size-5" />
          {t("route")}
          <span className="sr-only">{t("newTab")}</span>
        </a>
      )}
      {phone && (
        <a
          href={`tel:${phone.replace(/[^+\d]/g, "")}`}
          className="rounded-control border-inverse-muted hover:bg-inverse-foreground/10 inline-flex min-h-12 items-center justify-center gap-2 border px-5 font-semibold whitespace-nowrap transition-colors max-sm:flex-1"
        >
          <LineIcon name="phone" className="size-5" />
          {shortCall ? (
            <>
              <span className="md:hidden">{t("call")}</span>
              <span className="max-md:hidden">{phone}</span>
            </>
          ) : (
            phone
          )}
        </a>
      )}
    </div>
  );
}
