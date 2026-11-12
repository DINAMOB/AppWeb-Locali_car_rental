import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { Loading } from "@/components/loading";
import { SignOutButton } from "@/components/sign-out-button";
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
  const [t, tn] = await Promise.all([getTranslations("Account"), getTranslations("Nav")]);
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">{t("welcome", { name: user.name })}</h1>
      {/* The header hides this button on phones. */}
      <div className="sm:hidden">
        <SignOutButton label={tn("signOut")} />
      </div>
    </div>
  );
}
