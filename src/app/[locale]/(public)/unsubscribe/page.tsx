import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, PAGE_TITLE } from "@/components/ui";
import { checkUnsubscribeLink, getUnsubscribeState } from "@/server/newsletter";
import { unsubscribeAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Newsletter");
  return { title: t("unsubscribeTitle") };
}

export default async function UnsubscribePage({
  searchParams,
}: PageProps<"/[locale]/unsubscribe">) {
  const t = await getTranslations("Newsletter");
  return (
    <section className="max-w-prose space-y-4">
      <h1 className={PAGE_TITLE}>{t("unsubscribeTitle")}</h1>
      <Suspense fallback={<Loading />}>
        <Unsubscribe searchParams={searchParams} />
      </Suspense>
    </section>
  );
}

/**
 * A button, not an automatic unsubscribe on opening: mail scanners open links. The page shows
 * no name or address: the link may have been forwarded.
 */
async function Unsubscribe({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/unsubscribe">["searchParams"];
}) {
  const { u, t: token } = await searchParams;
  const t = await getTranslations("Newsletter");
  if (!checkUnsubscribeLink(u, token)) return <p role="alert">{t("invalidLink")}</p>;
  const state = await getUnsubscribeState(u);
  if (!state?.offersOptInAt) return <p role="status">{t("unsubscribed")}</p>;
  return (
    <form action={unsubscribeAction.bind(null, u, token as string)} className="space-y-4">
      <p>{t("unsubscribeText")}</p>
      <button type="submit" className={BUTTON_PRIMARY}>
        {t("unsubscribe")}
      </button>
    </form>
  );
}
