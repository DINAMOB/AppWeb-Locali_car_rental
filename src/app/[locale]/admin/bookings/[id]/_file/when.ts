import { getFormatter, getTranslations } from "next-intl/server";
import { formatDateTime } from "@/lib/date-format";

/** Date and time in the reader's language; "open end" for a courtesy car without a return. */
export async function getWhen() {
  const [format, tc] = await Promise.all([getFormatter(), getTranslations("Common")]);
  return (d: Date | null) => formatDateTime(format, d ?? tc("openEnd"));
}
