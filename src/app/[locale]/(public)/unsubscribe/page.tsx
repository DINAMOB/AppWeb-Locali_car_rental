import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY } from "@/components/ui";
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
    <section className="mx-auto max-w-prose space-y-6 py-8 md:py-16">
      <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">{t("unsubscribeTitle")}</h1>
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
  if (!checkUnsubscribeLink(u, token))
    return (
      <p role="alert" className="bg-surface rounded-card border-danger border-l-4 px-4 py-3">
        {t("invalidLink")}
      </p>
    );
  const state = await getUnsubscribeState(u);
  if (!state?.offersOptInAt)
    return (
      <p role="status" className="bg-surface rounded-card border-accent border-l-4 px-4 py-3">
        {t("unsubscribed")}
      </p>
    );
  return (
    <form action={unsubscribeAction.bind(null, u, token as string)} className="space-y-5">
      <p className="text-lg">{t("unsubscribeText")}</p>
      <button type="submit" className={`${BUTTON_PRIMARY} max-sm:w-full`}>
        {t("unsubscribe")}
      </button>
    </form>
  );
}
