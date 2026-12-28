import { getTranslations } from "next-intl/server";
import { EmailRecipient, EmailStatusBadge, EmailTemplateName } from "@/components/admin/email-log";
import { FileFold } from "@/components/admin/file-fold";
import { listBookingEmails } from "@/server/email-log";
import { getWhen } from "./when";

/**
 * Emails of this booking (D60): which one, to whom, when, and whether it left. Answers "I never
 * got it" without opening the provider's logs. The page has run requireAdmin("BOOKINGS").
 */
export async function BookingEmails({ bookingId }: { bookingId: string }) {
  const [t, when, rows] = await Promise.all([
    getTranslations("EmailLog"),
    getWhen(),
    listBookingEmails(bookingId),
  ]);
  if (rows.length === 0) return null;
  const failed = rows.some((r) => r.status === "FAILED");
  return (
    <FileFold
      id="booking-emails"
      title={t("bookingTitle")}
      aside={failed ? t("status.FAILED") : rows.length}
      tone={failed ? "warning" : "plain"}
    >
      <ul className="divide-y text-sm">
        {rows.map((r) => (
          <li
            key={r.id}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-2"
          >
            <span className="min-w-0 space-y-0.5">
              <span className="block font-medium">
                <EmailTemplateName template={r.template} />
              </span>
              <span className="text-muted block text-sm break-all">
                <span className="tabular-nums">{when(r.createdAt)}</span> ·{" "}
                <EmailRecipient recipient={r.recipient} />
              </span>
            </span>
            <EmailStatusBadge status={r.status} />
          </li>
        ))}
      </ul>
    </FileFold>
  );
}
