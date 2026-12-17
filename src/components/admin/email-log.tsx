import { useTranslations } from "next-intl";
import { ClientEmail } from "@/components/admin/client-email";
import { ERASED_RECIPIENT, type EmailLogStatus } from "@/lib/email-log";

// Pieces of the email log (D60), shared by /admin/audit/emails and the booking file.

/** Sent = green, failed = red, skipped on purpose = grey. The word always says the state. */
const STATUS_STYLE: Record<EmailLogStatus, string> = {
  SENT: "border-success text-success bg-success/10",
  FAILED: "border-danger text-danger bg-danger/10",
  SKIPPED: "bg-surface text-muted border-transparent",
};

export function EmailStatusBadge({ status }: { status: EmailLogStatus }) {
  const t = useTranslations("EmailLog");
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLE[status]}`}
    >
      {t(`status.${status}`)}
    </span>
  );
}

/** The address, "No email" for a placeholder, "Address erased" for a deleted account. */
export function EmailRecipient({ recipient }: { recipient: string }) {
  const t = useTranslations("EmailLog");
  if (recipient === ERASED_RECIPIENT) return <span className="text-muted">{t("erased")}</span>;
  return <ClientEmail email={recipient} />;
}

type Translator = {
  has: (key: never) => boolean;
  (key: never): string;
};

/**
 * Name of an email model: the one of /admin/emails (AdminEmails.kinds) when it is there, else
 * EmailLog.templates (internal emails), else the key itself.
 */
export function emailTemplateLabel(
  kinds: Translator,
  templates: Translator,
  template: string,
): string {
  const kind = `kinds.${template}` as never;
  if (kinds.has(kind)) return kinds(kind);
  const own = `templates.${template}` as never;
  return templates.has(own) ? templates(own) : template;
}

export function EmailTemplateName({ template }: { template: string }) {
  const kinds = useTranslations("AdminEmails");
  const templates = useTranslations("EmailLog");
  return (
    <>
      {emailTemplateLabel(
        kinds as unknown as Translator,
        templates as unknown as Translator,
        template,
      )}
    </>
  );
}
