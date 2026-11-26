import "server-only";
import { prisma } from "@/lib/prisma";
import type { ServicePartnerInput } from "@/lib/service-partner";

/** The after-sales partner (D34), or null while staff has not filled it in. */
export function getServicePartner() {
  return prisma.servicePartner.findUnique({ where: { id: 1 } });
}

export type ServicePartner = NonNullable<Awaited<ReturnType<typeof getServicePartner>>>;

/** Staff saves the partner. Invoices already issued keep the details they were issued with. */
export function saveServicePartner(staff: { name: string }, input: ServicePartnerInput) {
  const data = { ...input, updatedByName: staff.name };
  return prisma.servicePartner.upsert({
    where: { id: 1 },
    create: { id: 1, ...data },
    update: data,
  });
}
