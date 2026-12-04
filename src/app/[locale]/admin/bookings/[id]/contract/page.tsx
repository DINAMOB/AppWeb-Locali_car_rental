import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ActionButton } from "@/components/admin/action-button";
import { AmendmentForm } from "@/components/admin/amendment-form";
import { ContractDocument } from "@/components/contract-document";
import { Loading } from "@/components/loading";
import { logAuditAfterResponse } from "@/server/audit";
import { requireAdmin } from "@/server/auth";
import { contractCustomer, getContract } from "@/server/contracts";
import { getAgencySignature } from "@/server/site-settings";
import { AgencySignForm } from "@/components/admin/agency-sign-form";
import { BUTTON_PRIMARY } from "@/components/ui";
import { Link } from "@/i18n/navigation";
import { hasRealEmail } from "@/lib/client-email";
import { amendContractAction, resendSignLinkAction, signContractForAgencyAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Contract");
  return { title: t("title") };
}

export default function AdminContractPage({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/bookings/[id]/contract">) {
  return (
    <Suspense fallback={<Loading />}>
      <StaffContract params={params} searchParams={searchParams} />
    </Suspense>
  );
}

/** Staff copy of a booking's rental contract (printable). */
async function StaffContract({
  params,
  searchParams,
}: PageProps<"/[locale]/admin/bookings/[id]/contract">) {
  const { user } = await requireAdmin("BOOKINGS");
  const [{ id, locale }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  const [file, customer, agencySignature] = await Promise.all([
    getContract(id),
    contractCustomer(id),
    getAgencySignature(),
  ]);
  if (!file) notFound();
  const canEmail = customer !== null && hasRealEmail(customer.email);
  logAuditAfterResponse(user, {
    action: "contract.view",
    targetType: "booking",
    targetId: file.id,
  });
  const t = await getTranslations("Contract.signature");
  return (
    <ContractDocument
      signingFirst
      file={file}
      signedNotice={
        query.signed === "1" && file.signatures.agency
          ? t(file.signatures.customer ? "signedByAgencyDone" : "signedByAgency", {
              name: file.signatures.agency.signerName,
            })
          : undefined
      }
      backHref={`/admin/bookings/${file.id}`}
      amending={
        file.canSign ? (
          <AmendmentForm action={amendContractAction.bind(null, file.id)} />
        ) : undefined
      }
      signing={
        file.canSign && !file.signatures.agency ? (
          <div className="bg-background rounded-card shadow-card border-t-accent border border-t-4 p-4 sm:p-5 print:hidden">
            <AgencySignForm
              action={signContractForAgencyAction.bind(null, file.id, file.digest ?? "", locale)}
              canEmail={canEmail}
              stored={agencySignature?.drawing ?? null}
              labels={{
                draw: t("agencyDraw"),
                drawHint: t("drawHint"),
                clear: t("drawClear"),
                drawRequired: t("drawRequired"),
                signAndEmail: t("signAndEmail"),
                signAndOnSite: t("signAndOnSite"),
                noEmail: t("noEmail"),
                stored: t("agencyStored"),
                error: t("error"),
                changed: t("changed"),
              }}
            />
          </div>
        ) : file.canSign && !file.signatures.customer ? (
          // The agency has signed: the customer's turn, on site or by the link again.
          <div className="bg-background rounded-card shadow-card border-t-accent space-y-3 border border-t-4 p-4 sm:p-5 print:hidden">
            <p className="font-medium">{t("customerTurn")}</p>
            <div className="flex flex-wrap gap-3">
              <Link href={`/admin/bookings/${file.id}/contract/on-site`} className={BUTTON_PRIMARY}>
                {t("onSite")}
              </Link>
              {canEmail && (
                <ActionButton
                  label={t("resendLink")}
                  action={resendSignLinkAction.bind(null, file.id)}
                />
              )}
            </div>
          </div>
        ) : undefined
      }
    />
  );
}
