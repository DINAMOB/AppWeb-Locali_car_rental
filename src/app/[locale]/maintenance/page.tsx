import { useTranslations } from "next-intl";
import { getTranslations } from "next-intl/server";
import { connection } from "next/server";
import { Suspense } from "react";
import { DESCRIPTION } from "@/components/ui";
import { getLegalInfo } from "@/server/legal-documents";

export async function generateMetadata() {
  const t = await getTranslations("Maintenance");
  return { title: t("title"), robots: { index: false } };
}

// Shown instead of every public and customer page while the owner has switched maintenance on
// (src/proxy.ts rewrites to it, with a 503). Staff keep the back office.
export default function MaintenancePage() {
  const t = useTranslations("Maintenance");
  return (
    <section className="mx-auto max-w-prose space-y-6 py-12 text-center md:py-24">
      {/* The orange rule of the showroom bands, over the title. */}
      <span aria-hidden="true" className="bg-accent mx-auto block h-1 w-16" />
      <h1 className="text-[clamp(2.5rem,1.7rem+2.6vw,4rem)]">{t("title")}</h1>
      <p className={`${DESCRIPTION} mx-auto text-lg`}>{t("body")}</p>
      <Suspense fallback={null}>
        <Contact />
      </Suspense>
    </section>
  );
}

async function Contact() {
  await connection();
  const [t, info] = await Promise.all([getTranslations("Maintenance"), getLegalInfo()]);
  if (!info.phone) return null;
  return (
    <p className="font-medium">
      {t("contact")}{" "}
      <a
        href={`tel:${info.phone.replace(/\s+/g, "")}`}
        className="text-link inline-block py-2 tabular-nums underline"
      >
        {info.phone}
      </a>
    </p>
  );
}
