import { notFound } from "next/navigation";
import { connection } from "next/server";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { z } from "zod";
import { ContractDocument } from "@/components/contract-document";
import { Loading } from "@/components/loading";
import { SignContractForm } from "@/components/sign-contract-form";
import { isValidDocumentToken } from "@/lib/document-token";
import { env } from "@/lib/env";
import { getContract } from "@/server/contracts";
import { signContractByLinkAction } from "./actions";

export async function generateMetadata() {
  const t = await getTranslations("Contract");
  // A personal link: kept out of search engines.
  return { title: t("title"), robots: { index: false, follow: false } };
}

export default function SignByLinkPage({ params, searchParams }: PageProps<"/[locale]/sign/[id]">) {
  return (
    // <main> already gives the page column (wrap): no second gutter here.
    <div className="py-2 md:py-4">
      <Suspense fallback={<Loading />}>
        <SignByLink params={params} searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

/**
 * The contract opened from the email link (D34): no account, the signed link is the key. A wrong
 * or missing token is a 404, like an unknown booking: the page never says which one exists.
 */
async function SignByLink({ params, searchParams }: PageProps<"/[locale]/sign/[id]">) {
  await connection();
  const [{ id, locale }, query] = await Promise.all([params, searchParams]);
  const token = typeof query.t === "string" ? query.t : undefined;
  if (!z.uuid().safeParse(id).success) notFound();
  if (!isValidDocumentToken("contract-sign", id, token, env.BETTER_AUTH_SECRET)) notFound();
  const file = await getContract(id);
  if (!file) notFound();
  const t = await getTranslations("Contract.signature");
  return (
    <ContractDocument
      file={file}
      signedNotice={
        query.signed === "1" && file.signatures.customer ? t("signedByCustomer") : undefined
      }
      signingFirst
      signing={
        file.canSign && !file.signatures.customer ? (
          <SignContractForm
            action={signContractByLinkAction.bind(
              null,
              file.id,
              token ?? "",
              file.digest ?? "",
              locale,
            )}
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
        ) : undefined
      }
    />
  );
}
