import "server-only";
import { getTranslations } from "next-intl/server";
import { getAdminAccess } from "@/server/auth";

/** Icon names drawn by ConsoleIcon (src/components/admin/console-icon.tsx). */
export type ConsoleIconName =
  | "dashboard"
  | "planning"
  | "tasks"
  | "bookings"
  | "vehicles"
  | "discounts"
  | "users"
  | "verifications"
  | "drivers"
  | "payments"
  | "legal"
  | "emails"
  | "audit"
  | "help"
  | "tutorial"
  | "support"
  | "partner"
  | "updates"
  | "delivery"
  | "sav"
  | "options"
  | "returnFees"
  | "documents"
  | "site";

export type AdminSection = { href: string; label: string; icon: ConsoleIconName };
export type AdminSectionGroup = { label: string; items: AdminSection[] };

/**
 * The back office areas this staff member may open, grouped like a hosting console (daily
 * work first, management last). Empty groups are dropped. The pages check the right again.
 */
export async function listAdminSectionGroups(): Promise<AdminSectionGroup[]> {
  const [
    { can, owner },
    t,
    tg,
    tantai,
    taudit,
    tplanning,
    tdiscounts,
    tlegal,
    thelp,
    ttuto,
    temails,
    tpartner,
    tchangelog,
    tdelivery,
    tsav,
    treturn,
    tdocs,
    tsite,
  ] = await Promise.all([
    getAdminAccess(),
    getTranslations("Admin"),
    getTranslations("Admin.navGroups"),
    getTranslations("Antai"),
    getTranslations("Audit"),
    getTranslations("Planning"),
    getTranslations("Discounts"),
    getTranslations("LegalAdmin"),
    getTranslations("Help"),
    getTranslations("Tutorial"),
    getTranslations("AdminEmails"),
    getTranslations("Partner"),
    getTranslations("Changelog"),
    getTranslations("Delivery"),
    getTranslations("Sav"),
    getTranslations("ReturnCharges.settings"),
    getTranslations("DocumentsAdmin"),
    getTranslations("ClientEnvironment"),
  ]);
  const item = (show: boolean, href: string, label: string, icon: ConsoleIconName) =>
    show ? [{ href, label, icon }] : [];
  const groups: AdminSectionGroup[] = [
    {
      label: tg("daily"),
      items: [
        ...item(true, "/admin", t("dashboard"), "dashboard"),
        ...item(can("BOOKINGS"), "/admin/tasks", t("tasks"), "tasks"),
        ...item(can("BOOKINGS"), "/admin/planning", tplanning("title"), "planning"),
        ...item(can("BOOKINGS"), "/admin/bookings", t("bookings"), "bookings"),
        ...item(can("BOOKINGS"), "/admin/sav", tsav("title"), "sav"),
        ...item(can("FLEET"), "/admin/vehicles", t("vehicles"), "vehicles"),
      ],
    },
    {
      label: tg("customers"),
      items: [
        ...item(true, "/admin/users", t("users"), "users"),
        ...item(can("CUSTOMERS"), "/admin/drivers", tantai("title"), "drivers"),
        ...item(can("MARKETING"), "/admin/discounts", tdiscounts("title"), "discounts"),
      ],
    },
    {
      label: tg("management"),
      items: [
        // What customers see on the site (D66): message, theme, cars shown, view as a customer.
        ...item(can("MARKETING"), "/admin/site", tsite("nav"), "site"),
        ...item(can("PAYMENTS"), "/admin/payments", t("payments"), "payments"),
        ...item(can("PAYMENTS"), "/admin/partner", tpartner("nav"), "partner"),
        ...item(can("PAYMENTS"), "/admin/delivery", tdelivery("nav"), "delivery"),
        // The return fee scale (D59): the owner only.
        ...item(owner, "/admin/return-fees", treturn("nav"), "returnFees"),
        ...item(can("FLEET"), "/admin/vehicles/options", t("options.nav"), "options"),
        ...item(can("LEGAL"), "/admin/legal", tlegal("nav"), "legal"),
        ...item(can("LEGAL"), "/admin/documents", tdocs("nav"), "documents"),
        ...item(can("LEGAL"), "/admin/emails", temails("nav"), "emails"),
        ...item(can("AUDIT"), "/admin/audit", taudit("title"), "audit"),
      ],
    },
    {
      label: tg("support"),
      items: [
        ...item(true, "/admin/help", thelp("navLabel"), "help"),
        ...item(true, "/admin/tutorial", ttuto("nav"), "tutorial"),
        ...item(true, "/admin/updates", tchangelog("nav"), "updates"),
        // Everyone reports problems to the developer.
        ...item(true, "/admin/support", t("supportNav"), "support"),
      ],
    },
  ];
  return groups.filter((g) => g.items.length > 0);
}

/** Same areas as a flat list (the "page concerned" list of the problem report form). */
export async function listAdminSections(): Promise<AdminSection[]> {
  return (await listAdminSectionGroups()).flatMap((g) => g.items);
}
