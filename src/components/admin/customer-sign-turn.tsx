import { getTranslations } from "next-intl/server";
import { resendSignLinkAction } from "@/app/[locale]/admin/bookings/[id]/contract/actions";
import { ActionButton } from "@/components/admin/action-button";
import { BUTTON_PRIMARY, PHONE_ACTION } from "@/components/ui";
import { Link } from "@/i18n/navigation";

/**
 * The agency has signed, the customer not yet: staff choose (D86), here on this device or the
 * contract to sign by email. Either way the signed contract reaches the customer at the end.
 */
export async function CustomerSignTurn({
  bookingId,
  canEmail,
  docked = false,
}: {
  bookingId: string;
  canEmail: boolean;
  /** The page's next step: on phones the main button stays at the bottom of the screen. */
  docked?: boolean;
}) {
  const t = await getTranslations("Contract.signature");
  return (
    <div className="space-y-3">
      <p className="text-sm">{t(canEmail ? "customerTurn" : "noEmail")}</p>
      <div className="flex flex-wrap gap-3">
        <div className={docked ? PHONE_ACTION : ""}>
          <Link href={`/admin/bookings/${bookingId}/contract/on-site`} className={BUTTON_PRIMARY}>
            {t("onSite")}
          </Link>
        </div>
        {canEmail && (
          <ActionButton
            label={t("sendLink")}
            doneLabel={t("linkSent")}
            action={resendSignLinkAction.bind(null, bookingId)}
          />
        )}
      </div>
    </div>
  );
}
