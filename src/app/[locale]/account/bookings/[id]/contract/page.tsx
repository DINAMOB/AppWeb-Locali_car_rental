import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ContractDocument } from "@/components/contract-document";
import { Loading } from "@/components/loading";
import { SignContractForm } from "@/components/sign-contract-form";
import { requireUser } from "@/server/auth";
import { getCustomerContract } from "@/server/contracts";
import { signContractAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Contract");
  return { title: t("title") };
}

export default function AccountContractPage({
  params,
}: PageProps<"/[locale]/account/bookings/[id]/contract">) {
  return (
    <Suspense fallback={<Loading />}>
      <CustomerContract params={params} />
    </Suspense>
  );
}

/** The customer's rental contract, as frozen when they booked (printable). */
async function CustomerContract({
  params,
}: Pick<PageProps<"/[locale]/account/bookings/[id]/contract">, "params">) {
  const { user } = await requireUser();
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound(); // Postgres would throw
  // Filtered by the session's user id: someone else's booking is a 404.
  const file = await getCustomerContract(user.id, id);
  if (!file) notFound();
  const t = await getTranslations("Contract.signature");
  return (
    <ContractDocument
      file={file}
      backHref={`/account/bookings/${file.id}`}
      signing={
        file.canSign && !file.signatures.customer ? (
          <SignContractForm
            action={signContractAction.bind(null, file.id, file.digest ?? "")}
            labels={{
              name: t("name"),
              consent: t("consent"),
              submit: t("submit"),
              error: t("error"),
              changed: t("changed"),
            }}
          />
        ) : undefined
      }
    />
  );
}
