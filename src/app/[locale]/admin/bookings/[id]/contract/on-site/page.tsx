import { toLocale } from "@/i18n/routing";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ContractDocument } from "@/components/contract-document";
import { Loading } from "@/components/loading";
import { SignContractForm } from "@/components/sign-contract-form";
import { ACTION_LINK, PAGE_TITLE } from "@/components/ui";
import { Link, redirect } from "@/i18n/navigation";
import { requireAdmin } from "@/server/auth";
import { getContract } from "@/server/contracts";
import { signContractOnSiteAction } from "../actions";

export async function generateMetadata() {
  const t = await getTranslations("Contract.signature");
  return { title: t("onSiteTitle") };
}

export default function OnSiteSignPage({
  params,
}: PageProps<"/[locale]/admin/bookings/[id]/contract/on-site">) {
  return (
    <Suspense fallback={<Loading />}>
      <OnSiteSign params={params} />
    </Suspense>
  );
}

/**
 * The agency's phone or tablet becomes the customer's signing pad (owner request): the contract to
 * read, then name, consent and a drawn signature. A layer over the whole screen, so the back
 * office menu is out of the customer's way; the staff member signed in stays the witness.
 */
async function OnSiteSign({
  params,
}: Pick<PageProps<"/[locale]/admin/bookings/[id]/contract/on-site">, "params">) {
  await requireAdmin("BOOKINGS");
  const { id, locale } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  const file = await getContract(id);
  if (!file) notFound();
  // Nothing left for the customer to sign: back to the staff copy.
  if (!file.canSign || file.signatures.customer) {
    redirect({ href: `/admin/bookings/${id}/contract`, locale: toLocale(locale) });
  }
  const t = await getTranslations("Contract.signature");
  return (
    <div className="bg-canvas fixed inset-0 z-[60] overflow-y-auto">
      <div className="wrap space-y-6 py-4 sm:py-6">
        <div className="bg-background rounded-card shadow-card flex flex-wrap items-center justify-between gap-3 border p-4 sm:p-5 print:hidden">
          <div className="space-y-1">
            <h1 className={PAGE_TITLE}>{t("onSiteTitle")}</h1>
            <p className="text-muted text-sm">{t("onSiteIntro")}</p>
          </div>
          <Link href={`/admin/bookings/${id}/contract`} className={ACTION_LINK}>
            <span aria-hidden="true">←</span>
            {t("onSiteBack")}
          </Link>
        </div>
        <ContractDocument
          file={file}
          signing={
            <SignContractForm
              action={signContractOnSiteAction.bind(null, file.id, file.digest ?? "", locale)}
              labels={{
                firstName: t("firstName"),
                lastName: t("lastName"),
                consent: t("consent"),
                submit: t("submit"),
                error: t("error"),
                changed: t("changed"),
                draw: t("drawLabel"),
                drawHint: t("drawHint"),
                clear: t("drawClear"),
                drawRequired: t("drawRequired"),
              }}
            />
          }
        />
      </div>
    </div>
  );
}
