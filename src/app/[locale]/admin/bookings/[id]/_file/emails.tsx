import { getTranslations } from "next-intl/server";
import { EmailRecipient, EmailStatusBadge, EmailTemplateName } from "@/components/admin/email-log";
import { SECTION_TITLE } from "@/components/ui";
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
  return (
    <section
      aria-labelledby="booking-emails"
      className="bg-background rounded-card shadow-card space-y-3 border p-4 sm:p-5 print:hidden"
    >
      <h2 id="booking-emails" className={SECTION_TITLE}>
        {t("bookingTitle")}
      </h2>
      {rows.length === 0 ? (
        <p className="text-muted text-sm">{t("bookingEmpty")}</p>
      ) : (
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
      )}
    </section>
  );
}
