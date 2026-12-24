"use client";

import { useState } from "react";
import { BookingExtrasFields } from "@/components/booking-extras-fields";
import { ContactFields, IdentityFields, LicenseFields } from "@/components/driver-form";
import { Field } from "@/components/field";
import { FIELD_CONTROL } from "@/components/ui";
import { keptDetails } from "@/lib/kept-details";
import { FIRST_NAME_FIELD, LAST_NAME_FIELD } from "@/lib/person-name";

export const BOOKING_LEGEND = "font-display mb-4 text-[2rem]";

/**
 * A visitor's name, e-mail and contact details, filled with what they typed before switching car
 * or ticking an option (lib/kept-details.ts). A reload starts empty, like the server's page.
 */
export function GuestContactFields({
  labels,
}: {
  labels: { firstName: string; lastName: string; email: string; emailHint: string };
}) {
  const [kept] = useState(keptDetails);
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label={labels.firstName}>
          <input
            name={FIRST_NAME_FIELD}
            required
            maxLength={50}
            autoComplete="given-name"
            defaultValue={kept[FIRST_NAME_FIELD]}
            className={FIELD_CONTROL}
          />
        </Field>
        <Field label={labels.lastName}>
          <input
            name={LAST_NAME_FIELD}
            required
            maxLength={50}
            autoComplete="family-name"
            defaultValue={kept[LAST_NAME_FIELD]}
            className={FIELD_CONTROL}
          />
        </Field>
        <Field label={labels.email} hint={labels.emailHint} className="sm:col-span-2">
          <input
            name="email"
            type="email"
            required
            maxLength={200}
            autoComplete="email"
            defaultValue={kept.email}
            className={FIELD_CONTROL}
          />
        </Field>
      </div>
      {/* The heading above ("Your details") covers these fields too. */}
      <ContactFields values={kept} wide legend="sr-only" />
    </div>
  );
}

/** The licence and the identity document of a visitor, filled the same way. */
export function GuestLicenseFields() {
  const [kept] = useState(keptDetails);
  return (
    <div className="space-y-6">
      <LicenseFields values={kept} wide legend={BOOKING_LEGEND} />
      <IdentityFields values={kept} wide legend="mb-3 text-lg font-semibold" />
    </div>
  );
}

/** Flight number and note, filled the same way. Needs the "Booking.extras" texts. */
export function KeptExtrasFields() {
  const [kept] = useState(keptDetails);
  return <BookingExtrasFields values={kept} />;
}
