import { NextIntlClientProvider } from "next-intl";
import { getMessages } from "next-intl/server";
import { saveClientDriverAction } from "@/app/[locale]/admin/bookings/new/actions";
import { DriverForm } from "@/components/driver-form";
import { calendarDay } from "@/lib/driver";
import type { getClient } from "@/server/agency-clients";

const day = (d: Date | null) => (d ? calendarDay(d) : null);

/** A customer's driver details, typed by the agency: booking steps and booking file. */
export async function ClientDriverForm({
  client,
  licenseFirst,
}: {
  client: NonNullable<Awaited<ReturnType<typeof getClient>>>;
  /** At the counter, the licence in hand: its fields first, its number required. */
  licenseFirst?: boolean;
}) {
  const { Driver, Common } = await getMessages();
  return (
    <NextIntlClientProvider messages={{ Driver, Common }}>
      <DriverForm
        next={null}
        licenseFirst={licenseFirst}
        saveAction={saveClientDriverAction.bind(null, client.id)}
        values={{
          phone: client.phone,
          birthDate: day(client.birthDate),
          addressLine: client.addressLine,
          postalCode: client.postalCode,
          city: client.city,
          country: client.country,
          licenseNumber: client.licenseNumber,
          idDocumentNumber: client.idDocumentNumber,
          licenseIssuedOn: day(client.licenseIssuedOn),
          licenseExpiresOn: day(client.licenseExpiresOn),
        }}
      />
    </NextIntlClientProvider>
  );
}
