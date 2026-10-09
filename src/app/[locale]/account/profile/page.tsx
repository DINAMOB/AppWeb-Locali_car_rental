import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { DeleteAccount } from "@/components/delete-account";
import { Loading } from "@/components/loading";
import { requireUser } from "@/server/auth";

export default async function AccountProfilePage() {
  const t = await getTranslations("Account");
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("profile")}</h1>
      <Suspense fallback={<Loading />}>
        <Profile />
      </Suspense>
    </section>
  );
}

async function Profile() {
  const { user } = await requireUser();
  const [ta, tc] = await Promise.all([getTranslations("Auth"), getTranslations("Common")]);
  return (
    <div className="space-y-6">
      <dl className="space-y-2">
        <dt className="text-muted text-sm">{ta("name")}</dt>
        <dd>{user.name}</dd>
        <dt className="text-muted text-sm">{ta("email")}</dt>
        <dd>{user.email}</dd>
      </dl>
      <p className="text-muted text-sm">{tc("comingSoon")}</p>
      <DeleteAccount />
    </div>
  );
}
