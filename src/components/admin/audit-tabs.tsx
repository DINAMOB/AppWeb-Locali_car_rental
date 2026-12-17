import { getTranslations } from "next-intl/server";
import { TabLinks } from "@/components/tab-links";

/** The two logs of the AUDIT right: staff actions, and the emails sent (D60). */
export async function AuditTabs({ current }: { current: "actions" | "emails" }) {
  const [t, tlog] = await Promise.all([getTranslations("Audit"), getTranslations("EmailLog")]);
  return (
    <TabLinks
      look="pills"
      label={t("title")}
      current={current}
      tabs={[
        { key: "actions", label: tlog("tabs.actions"), href: "/admin/audit" },
        { key: "emails", label: tlog("tabs.emails"), href: "/admin/audit/emails" },
      ]}
    />
  );
}
