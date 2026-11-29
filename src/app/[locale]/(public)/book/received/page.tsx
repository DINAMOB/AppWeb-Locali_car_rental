import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { BUTTON_PRIMARY, PAGE_TITLE } from "@/components/ui";
import { Link } from "@/i18n/navigation";

export async function generateMetadata() {
  const t = await getTranslations("Booking.received");
  return { title: t("title") };
}

/**
 * After a booking without an account: what to do next (confirm by email). Reads nothing from the
 * database: the reference in the URL is only echoed back, and only when it looks like one.
 */
export default function BookingReceivedPage({
  searchParams,
}: PageProps<"/[locale]/book/received">) {
  return (
    <Suspense fallback={<Loading />}>
      <Received searchParams={searchParams} />
    </Suspense>
  );
}

async function Received({
  searchParams,
}: {
  searchParams: PageProps<"/[locale]/book/received">["searchParams"];
}) {
  const [t, query] = await Promise.all([getTranslations("Booking.received"), searchParams]);
  const reference =
    typeof query.reference === "string" && /^LOC-[A-Z0-9]{6}$/.test(query.reference)
      ? query.reference
      : null;
  // With an account: the link also sets the password. Without: a plain confirmation link (D37).
  const account = query.account === "1";
  const steps = account
    ? (["step1", "step2", "step3"] as const)
    : (["step1", "linkStep2", "linkStep3"] as const);
  return (
    <article className="max-w-2xl space-y-6">
      <h1 className={PAGE_TITLE}>{t("title")}</h1>
      {reference && (
        <p className="text-muted font-mono text-sm tracking-widest">
          {t("reference", { reference })}
        </p>
      )}
      <ol className="space-y-3">
        {steps.map((step, i) => (
          <li key={step} className="flex gap-4">
            <span
              aria-hidden="true"
              className="bg-selected text-selected-foreground grid size-8 shrink-0 place-items-center rounded-full text-sm font-semibold"
            >
              {i + 1}
            </span>
            <p className="pt-1">{t(step)}</p>
          </li>
        ))}
      </ol>
      <p className="text-muted text-sm">{t(account ? "spam" : "linkSpam")}</p>
      <Link href={account ? "/sign-in" : "/cars"} className={BUTTON_PRIMARY}>
        {t(account ? "signIn" : "cars")}
      </Link>
    </article>
  );
}
