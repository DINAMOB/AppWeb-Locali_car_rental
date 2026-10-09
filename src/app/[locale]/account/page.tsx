import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { requireUser } from "@/server/auth";

export default function AccountPage() {
  return (
    <Suspense fallback={<Loading />}>
      <Dashboard />
    </Suspense>
  );
}

async function Dashboard() {
  const { user } = await requireUser();
  const t = await getTranslations("Account");
  return <h1 className="text-2xl font-semibold">{t("welcome", { name: user.name })}</h1>;
}
