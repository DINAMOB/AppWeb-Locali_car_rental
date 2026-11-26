import { useTranslations } from "next-intl";
import { hasRealEmail } from "@/lib/client-email";

/** A customer's address, or "No email" for one who gave none (never the placeholder, D28). */
export function ClientEmail({ email }: { email: string }) {
  const t = useTranslations("AgencyBooking");
  return <>{hasRealEmail(email) ? email : t("noEmail")}</>;
}
