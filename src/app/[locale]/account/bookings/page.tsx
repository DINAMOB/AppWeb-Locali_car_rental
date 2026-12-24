import { getLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";

/** The bookings are the account's home now; this address stays for the links already sent. */
export default async function AccountBookingsPage() {
  redirect({ href: "/account", locale: await getLocale() });
}
