import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { StartTourButton } from "@/components/admin/start-tour-button";
import { Loading } from "@/components/loading";
import { ACTION_LINK, SECTION_TITLE } from "@/components/ui";
import { ConsolePageHead, ICON_BADGE, PANEL } from "@/components/admin/console-panel";
import { ConsoleIcon } from "@/components/admin/console-icon";
import { Link } from "@/i18n/navigation";
import { allowedSteps, TOURS } from "@/lib/admin-tours";
import { getAdminAccess } from "@/server/auth";

export async function generateMetadata() {
  const t = await getTranslations("Tutorial");
  return { title: t("title") };
}

// Guided tours of the back office (D30): every staff member, each tour limited to the screens
// their rights open.
export default function AdminTutorialPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Tours />
    </Suspense>
  );
}

async function Tours() {
  const [{ can }, t] = await Promise.all([getAdminAccess(), getTranslations("Tutorial")]);
  return (
    <article className="max-w-4xl space-y-5">
      <ConsolePageHead title={t("title")} />
      <ul className="grid gap-4 sm:grid-cols-2">
        {TOURS.map((tour) => {
          const steps = allowedSteps(tour, can);
          return (
            <li key={tour.id} className={`${PANEL} flex flex-col gap-3 p-5`}>
              <div className="flex items-center gap-3">
                <span className={ICON_BADGE}>
                  <ConsoleIcon name="tutorial" />
                </span>
                <h2 className={SECTION_TITLE}>
                  {t(`tours.${tour.id}.title` as Parameters<typeof t>[0])}
                </h2>
              </div>
              <p className="text-muted flex-1 text-sm">
                {t(`tours.${tour.id}.intro` as Parameters<typeof t>[0])}
              </p>
              <p className="text-sm font-medium tabular-nums">
                {t("steps", { count: steps.length })}
              </p>
              {steps.length > 0 ? (
                <StartTourButton tour={tour.id} steps={steps} />
              ) : (
                <p className="text-muted text-sm">{t("noStep")}</p>
              )}
            </li>
          );
        })}
      </ul>
      <Link href="/admin/help" className={ACTION_LINK}>
        {t("helpLink")}
        <span aria-hidden="true">→</span>
      </Link>
    </article>
  );
}
