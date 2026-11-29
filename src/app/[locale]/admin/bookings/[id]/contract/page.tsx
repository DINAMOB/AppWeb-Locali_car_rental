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
import { getContract } from "@/server/contracts";
import { amendContractAction, signContractForAgencyAction } from "./actions";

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
  const [{ id }, query] = await Promise.all([params, searchParams]);
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  const file = await getContract(id);
  if (!file) notFound();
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
          ? t(file.signatures.customer ? "signedByAgencyDone" : "signedByAgency")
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
          <div className="print:hidden">
            <ActionButton
              variant="primary"
              label={t("signForAgency")}
              confirm={t("signForAgencyConfirm")}
              action={signContractForAgencyAction.bind(null, file.id, file.digest ?? "")}
            />
          </div>
        ) : undefined
      }
    />
  );
}
